import { randomBytes } from "node:crypto";
import {
  decodeEventLog,
  formatUnits,
  getAddress,
  isAddress,
  parseUnits,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import {
  BSC_NETWORKS,
  ERC20_READ_ABI,
  createBscClient,
  type BscNetwork,
} from "../bsc/index.js";
import type { ReplayStore } from "./replay.js";
import type {
  X402Asset,
  X402ChallengeResponse,
  X402PaymentProof,
  X402PaymentRequirements,
  X402ProbeFinding,
  X402ProbeResult,
  X402VerificationResult,
} from "./types.js";

const TX_HASH_RE = /^0x[0-9a-fA-F]{64}$/;

export interface CreateChallengeInput {
  payTo: string;
  amount: string;
  asset?: X402Asset;
  network?: BscNetwork;
  resource: string;
  description?: string;
  mimeType?: string;
  maxTimeoutSeconds?: number;
  nonce?: string;
}

export function createX402Challenge(input: CreateChallengeInput): {
  status: 402;
  headers: Record<string, string>;
  body: X402ChallengeResponse;
  requirement: X402PaymentRequirements;
} {
  if (!isAddress(input.payTo)) {
    throw new Error(`Invalid payTo BSC address: ${input.payTo}`);
  }
  const amountNum = Number(input.amount);
  if (!Number.isFinite(amountNum) || amountNum <= 0) {
    throw new Error(`Amount must be a positive number: ${input.amount}`);
  }

  const network: BscNetwork = input.network ?? "bsc-mainnet";
  const asset: X402Asset = input.asset ?? "FET";
  const cfg = BSC_NETWORKS[network];
  const decimals = 18;
  const maxAmountRequired = parseUnits(input.amount, decimals).toString();
  const maxTimeoutSeconds = input.maxTimeoutSeconds ?? 300;
  const nonce = input.nonce ?? randomBytes(16).toString("hex");
  const expiresAt = new Date(Date.now() + maxTimeoutSeconds * 1000).toISOString();

  const requirement: X402PaymentRequirements = {
    x402Version: 1,
    scheme: "exact",
    network,
    chainId: cfg.chainId,
    asset,
    assetAddress: getAddress(cfg.tokens[asset]),
    decimals,
    payTo: getAddress(input.payTo),
    maxAmountRequired,
    amountFormatted: input.amount,
    resource: input.resource,
    description: input.description ?? `Pay ${input.amount} ${asset} on ${network} to access ${input.resource}`,
    mimeType: input.mimeType ?? "application/json",
    maxTimeoutSeconds,
    nonce,
    expiresAt,
  };

  const body: X402ChallengeResponse = {
    x402Version: 1,
    error: "Payment Required",
    accepts: [requirement],
  };

  const encoded = Buffer.from(JSON.stringify(body), "utf-8").toString("base64");
  return {
    status: 402,
    headers: {
      "Content-Type": "application/json",
      "X-PAYMENT-REQUIRED": encoded,
    },
    body,
    requirement,
  };
}

export function parseX402PaymentHeader(headerValue: string): X402PaymentProof {
  const trimmed = headerValue.trim();
  if (!trimmed) {
    throw new Error("Empty X-PAYMENT header");
  }

  let parsedObj: unknown;
  if (trimmed.startsWith("{")) {
    parsedObj = JSON.parse(trimmed);
  } else {
    const decoded = Buffer.from(trimmed, "base64").toString("utf-8");
    parsedObj = JSON.parse(decoded);
  }

  if (!parsedObj || typeof parsedObj !== "object") {
    throw new Error("Invalid X-PAYMENT payload structure");
  }

  const obj = parsedObj as Record<string, unknown>;
  const txHash = obj.txHash;
  if (typeof txHash !== "string" || !TX_HASH_RE.test(txHash)) {
    throw new Error("X-PAYMENT missing valid 32-byte hex txHash");
  }

  const network = obj.network === "bsc-testnet" ? "bsc-testnet" : "bsc-mainnet";
  let payer: Address | undefined;
  if (typeof obj.payer === "string" && obj.payer.length > 0) {
    if (!isAddress(obj.payer)) {
      throw new Error(`Invalid payer address in X-PAYMENT: ${obj.payer}`);
    }
    payer = getAddress(obj.payer);
  }

  const asset =
    obj.asset === "FET" || obj.asset === "USDC" || obj.asset === "USDT"
      ? obj.asset
      : undefined;

  return {
    txHash: txHash as Hex,
    network,
    asset,
    payer,
    nonce: typeof obj.nonce === "string" ? obj.nonce : undefined,
  };
}

export interface VerifyX402Input {
  headerValue: string;
  expectedPayTo: string;
  expectedMinAmount: string;
  expectedAsset?: X402Asset;
  expectedNetwork?: BscNetwork;
  replayStore?: ReplayStore;
  minConfirmations?: number;
  maxTxAgeSeconds?: number;
  nowSeconds?: number;
  rpcUrl?: string;
  client?: PublicClient;
}

export async function verifyX402BscPayment(
  input: VerifyX402Input
): Promise<X402VerificationResult> {
  let proof: X402PaymentProof;
  try {
    proof = parseX402PaymentHeader(input.headerValue);
  } catch (err) {
    return {
      valid: false,
      reason: err instanceof Error ? err.message : "Failed to parse X-PAYMENT header",
    };
  }

  const network: BscNetwork = input.expectedNetwork ?? proof.network;
  const asset: X402Asset = input.expectedAsset ?? proof.asset ?? "FET";

  if (proof.network !== network) {
    return {
      valid: false,
      txHash: proof.txHash,
      reason: `Network mismatch: proof is for ${proof.network}, expected ${network}`,
    };
  }

  if (input.replayStore?.has(proof.txHash)) {
    return {
      valid: false,
      txHash: proof.txHash,
      reason: "Transaction hash has already been consumed (replay rejected).",
    };
  }

  if (!isAddress(input.expectedPayTo)) {
    return {
      valid: false,
      txHash: proof.txHash,
      reason: `Invalid expectedPayTo address: ${input.expectedPayTo}`,
    };
  }

  const payTo = getAddress(input.expectedPayTo);
  const cfg = BSC_NETWORKS[network];
  const expectedAssetAddress = getAddress(cfg.tokens[asset]);
  const minRaw = parseUnits(input.expectedMinAmount, 18);
  const client = input.client ?? createBscClient(network, input.rpcUrl);

  let receipt;
  try {
    receipt = await client.getTransactionReceipt({ hash: proof.txHash });
  } catch (err) {
    return {
      valid: false,
      txHash: proof.txHash,
      reason: `Transaction receipt not found on ${network}: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  if (receipt.status !== "success") {
    return {
      valid: false,
      txHash: proof.txHash,
      reason: `Transaction reverted on ${network}.`,
    };
  }

  let confirmations: number | undefined;
  if (input.minConfirmations !== undefined && input.minConfirmations > 0) {
    const latestBlock = await client.getBlockNumber();
    const diff = Number(latestBlock - receipt.blockNumber) + 1;
    confirmations = diff;
    if (diff < input.minConfirmations) {
      return {
        valid: false,
        txHash: proof.txHash,
        blockNumber: receipt.blockNumber.toString(),
        confirmations: diff,
        reason: `Insufficient confirmations: ${diff} observed, ${input.minConfirmations} required.`,
      };
    }
  }

  let txAgeSeconds: number | undefined;
  if (input.maxTxAgeSeconds !== undefined && input.maxTxAgeSeconds > 0) {
    const block = await client.getBlock({ blockNumber: receipt.blockNumber });
    const nowSec = input.nowSeconds ?? Math.floor(Date.now() / 1000);
    const age = nowSec - Number(block.timestamp);
    txAgeSeconds = age;
    if (age > input.maxTxAgeSeconds) {
      return {
        valid: false,
        txHash: proof.txHash,
        blockNumber: receipt.blockNumber.toString(),
        txAgeSeconds: age,
        reason: `Stale transaction rejected: age ${age}s exceeds maxTxAgeSeconds (${input.maxTxAgeSeconds}s).`,
      };
    }
  }

  for (const log of receipt.logs) {
    if (getAddress(log.address) !== expectedAssetAddress) {
      continue;
    }
    try {
      const decoded = decodeEventLog({
        abi: ERC20_READ_ABI,
        data: log.data,
        topics: log.topics,
      });
      if (decoded.eventName !== "Transfer") continue;
      const from = getAddress(decoded.args.from);
      const to = getAddress(decoded.args.to);
      const value = decoded.args.value;

      if (to !== payTo) continue;
      if (proof.payer && from !== proof.payer) continue;
      if (value < minRaw) {
        return {
          valid: false,
          txHash: proof.txHash,
          payer: from,
          recipient: to,
          asset,
          amountRaw: value.toString(),
          amountFormatted: formatUnits(value, 18),
          reason: `Insufficient payment: received ${formatUnits(value, 18)} ${asset}, required ${input.expectedMinAmount} ${asset}.`,
        };
      }

      input.replayStore?.consume(proof.txHash);
      return {
        valid: true,
        txHash: proof.txHash,
        payer: from,
        recipient: to,
        asset,
        amountRaw: value.toString(),
        amountFormatted: formatUnits(value, 18),
        blockNumber: receipt.blockNumber.toString(),
        ...(confirmations !== undefined ? { confirmations } : {}),
        ...(txAgeSeconds !== undefined ? { txAgeSeconds } : {}),
      };
    } catch {
      // Non-Transfer event from same token contract
    }
  }

  return {
    valid: false,
    txHash: proof.txHash,
    reason: `No matching ${asset} (${expectedAssetAddress}) Transfer to ${payTo} found in transaction logs.`,
  };
}

export async function probeX402Endpoint(options: {
  url: string;
  fetchImpl?: typeof fetch;
}): Promise<X402ProbeResult> {
  const findings: X402ProbeFinding[] = [];
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(options.url);
  } catch {
    return {
      url: options.url,
      reachable: false,
      httpStatus: null,
      isX402Challenge: false,
      acceptsCount: 0,
      accepts: [],
      safeToPay: false,
      findings: [
        {
          code: "INVALID_URL",
          severity: "fail",
          message: "Endpoint URL is not valid.",
        },
      ],
    };
  }

  const isLocal =
    parsedUrl.hostname === "localhost" || parsedUrl.hostname === "127.0.0.1";
  if (parsedUrl.protocol !== "https:" && !isLocal) {
    return {
      url: options.url,
      reachable: false,
      httpStatus: null,
      isX402Challenge: false,
      acceptsCount: 0,
      accepts: [],
      safeToPay: false,
      findings: [
        {
          code: "NON_HTTPS_REFUSED",
          severity: "fail",
          message: "Refusing to probe non-HTTPS remote x402 endpoint.",
        },
      ],
    };
  }

  const fetcher = options.fetchImpl ?? fetch;
  try {
    const resp = await fetcher(options.url, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });

    const httpStatus = resp.status;
    let bodyJson: Record<string, unknown> | null = null;
    try {
      bodyJson = (await resp.json()) as Record<string, unknown>;
    } catch {
      bodyJson = null;
    }

    const accepts = Array.isArray(bodyJson?.accepts) ? bodyJson.accepts : [];
    const isX402Challenge = httpStatus === 402 && accepts.length > 0;

    if (httpStatus !== 402) {
      findings.push({
        code: "NOT_HTTP_402",
        severity: "warn",
        message: `Endpoint returned HTTP ${httpStatus} instead of 402 Payment Required.`,
      });
    } else if (accepts.length === 0) {
      findings.push({
        code: "MISSING_ACCEPTS_ARRAY",
        severity: "fail",
        message: "HTTP 402 response is missing a non-empty accepts[] payment requirements array.",
      });
    } else {
      for (const item of accepts) {
        const rec = item as Record<string, unknown>;
        if (typeof rec.payTo !== "string" || !isAddress(rec.payTo)) {
          findings.push({
            code: "INVALID_PAY_TO",
            severity: "fail",
            message: `Invalid or non-EVM payTo address in accepts entry: ${String(rec.payTo)}`,
          });
        }
        if (rec.maxAmountRequired === undefined || Number(rec.maxAmountRequired) <= 0) {
          findings.push({
            code: "INVALID_AMOUNT",
            severity: "fail",
            message: `Invalid maxAmountRequired value: ${String(rec.maxAmountRequired)}`,
          });
        }
      }
      if (findings.length === 0) {
        findings.push({
          code: "VALID_X402_CHALLENGE",
          severity: "info",
          message: `Endpoint returned a valid x402 challenge with ${accepts.length} payment option(s).`,
        });
      }
    }

    const safeToPay = isX402Challenge && !findings.some((f) => f.severity === "fail");
    return {
      url: options.url,
      reachable: true,
      httpStatus,
      isX402Challenge,
      acceptsCount: accepts.length,
      accepts,
      safeToPay,
      findings,
    };
  } catch (err) {
    return {
      url: options.url,
      reachable: false,
      httpStatus: null,
      isX402Challenge: false,
      acceptsCount: 0,
      accepts: [],
      safeToPay: false,
      findings: [
        {
          code: "ENDPOINT_UNREACHABLE",
          severity: "fail",
          message: err instanceof Error ? err.message : String(err),
        },
      ],
    };
  }
}
