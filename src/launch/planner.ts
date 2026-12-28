import { isAddress } from "viem";
import { preflightToken, type BscNetwork } from "../bsc/index.js";
import {
  TokenizeRequestSchema,
  type AgentLaunchTokenSummary,
  type TokenizePlanFinding,
  type TokenizePlanResult,
  type TokenizeRequest,
} from "./types.js";

const FETCH_AGENT_ADDRESS_RE = /^agent1[a-z0-9]{38,64}$/;

export function planTokenize(input: TokenizeRequest): TokenizePlanResult {
  const parsed = TokenizeRequestSchema.safeParse(input);
  if (!parsed.success) {
    const findings: TokenizePlanFinding[] = parsed.error.issues.map((iss) => ({
      code: "SCHEMA_VALIDATION_ERROR",
      severity: "fail",
      message: `${iss.path.join(".") || "input"}: ${iss.message}`,
    }));
    return {
      valid: false,
      dryRun: true,
      network: input.chainId === 97 ? "bsc-testnet" : "bsc-mainnet",
      sdkPayload: {
        agentAddress: input.agentAddress ?? "",
        name: input.name ?? "",
        symbol: input.symbol ?? "",
        description: input.description ?? "",
        chainId: input.chainId === 97 ? 97 : 56,
        category: input.category ?? "infrastructure",
      },
      findings,
      handoffGuidance: "Fix all schema validation errors before calling @fetchai/agent-launch-sdk tokenize().",
    };
  }

  const data = parsed.data;
  const network: BscNetwork = data.chainId === 97 ? "bsc-testnet" : "bsc-mainnet";
  const findings: TokenizePlanFinding[] = [];

  const isFetchAddr = FETCH_AGENT_ADDRESS_RE.test(data.agentAddress);
  const isEvmAddr = isAddress(data.agentAddress);

  if (!isFetchAddr && !isEvmAddr) {
    findings.push({
      code: "UNRECOGNIZED_AGENT_ADDRESS",
      severity: "fail",
      message:
        "agentAddress must be a valid Fetch.ai Agentverse bech32 address (agent1...) or an EVM address.",
    });
  } else if (isEvmAddr && !isFetchAddr) {
    findings.push({
      code: "EVM_AGENT_ADDRESS_USED",
      severity: "warn",
      message:
        "agentAddress is an EVM address. Confirm your Agent Launch target expects an EVM address rather than a Fetch.ai agent1... identifier.",
    });
  }

  if (data.maxWalletAmount !== undefined && data.maxWalletAmount > 5) {
    findings.push({
      code: "HIGH_MAX_WALLET_PERCENT",
      severity: "warn",
      message: `maxWalletAmount (${data.maxWalletAmount}%) exceeds 5%. Lower wallet caps reduce concentration risk at launch.`,
    });
  }

  if (data.initialBuyAmount !== undefined && data.initialBuyAmount > 10_000) {
    findings.push({
      code: "LARGE_INITIAL_BUY",
      severity: "warn",
      message: `initialBuyAmount (${data.initialBuyAmount} FET) is high. Double-check wallet FET liquidity and slippage before live execution.`,
    });
  }

  if (data.dryRun) {
    findings.push({
      code: "DRY_RUN_SAFEGUARD",
      severity: "info",
      message:
        "Dry-run safeguard active. No transaction or Agent Launch API write was executed. Pass this payload to @fetchai/agent-launch-sdk tokenize() after human review.",
    });
  } else {
    findings.push({
      code: "LIVE_EXECUTION_REQUESTED",
      severity: "warn",
      message:
        "dryRun=false requested. Requires AGENTVERSE_API_KEY and explicit human confirmation of the returned handoff_link.",
    });
  }

  const { dryRun, ...sdkPayload } = data;
  const valid = !findings.some((f) => f.severity === "fail");

  return {
    valid,
    dryRun,
    network,
    sdkPayload,
    findings,
    handoffGuidance: valid
      ? "Payload is ready for @fetchai/agent-launch-sdk tokenize(sdkPayload). Review the returned handoff_link before signing on BNB Chain."
      : "Resolve all failing findings before submitting to Agent Launch.",
  };
}

export interface FetchTokenOptions {
  address: string;
  network?: BscNetwork;
  apiBaseUrl?: string;
  rpcUrl?: string;
  fetchImpl?: typeof fetch;
}

export async function fetchAgentLaunchToken(
  options: FetchTokenOptions
): Promise<AgentLaunchTokenSummary> {
  const network: BscNetwork = options.network ?? "bsc-mainnet";
  const apiBase = (options.apiBaseUrl ?? "https://agent-launch.ai/api").replace(/\/$/, "");
  const fetcher = options.fetchImpl ?? fetch;
  const targetLower = options.address.toLowerCase();

  try {
    const resp = await fetcher(`${apiBase}/tokens`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8_000),
    });
    if (resp.ok) {
      const raw = (await resp.json()) as unknown;
      const list: Record<string, unknown>[] = Array.isArray(raw)
        ? (raw as Record<string, unknown>[])
        : Array.isArray((raw as { tokens?: unknown })?.tokens)
          ? ((raw as { tokens: Record<string, unknown>[] }).tokens)
          : Array.isArray((raw as { data?: unknown })?.data)
            ? ((raw as { data: Record<string, unknown>[] }).data)
            : raw && typeof raw === "object"
              ? [raw as Record<string, unknown>]
              : [];

      const data = list.find((item) => {
        const addr = String(item.address ?? item.token_address ?? item.contract_address ?? "").toLowerCase();
        return addr === targetLower;
      }) ?? (list.length === 1 && !list[0]?.address && !list[0]?.token_address ? list[0] : undefined);

      if (data) {
        const graduated =
          typeof data.listed === "boolean"
            ? data.listed
            : typeof data.graduated === "boolean"
              ? data.graduated
              : null;
        return {
          address: options.address,
          network,
          source: "agentlaunch-api",
          name: typeof data.name === "string" ? data.name : null,
          symbol: typeof data.symbol === "string" ? data.symbol : null,
          priceFet:
            data.price !== undefined
              ? String(data.price)
              : data.price_fet !== undefined
                ? String(data.price_fet)
                : null,
          priceUsd: data.price_usd !== undefined ? String(data.price_usd) : null,
          marketCapFet:
            data.market_cap !== undefined
              ? String(data.market_cap)
              : data.market_cap_fet !== undefined
                ? String(data.market_cap_fet)
                : null,
          graduated,
          progress: typeof data.progress === "number" ? data.progress : null,
          holders: typeof data.holders === "number" ? data.holders : null,
          agentId: typeof data.agentId === "string" ? data.agentId : typeof data.agent_id === "string" ? data.agent_id : null,
          onChainVerified: true,
          explorerUrl:
            network === "bsc-mainnet"
              ? `https://bscscan.com/token/${options.address}`
              : `https://testnet.bscscan.com/token/${options.address}`,
        };
      }
    }
  } catch {
    // Fall back to direct BNB Chain RPC inspection
  }

  const onChain = await preflightToken({
    address: options.address,
    network,
    rpcUrl: options.rpcUrl,
  });

  return {
    address: onChain.address,
    network,
    source: "bsc-rpc-fallback",
    name: onChain.erc20.name,
    symbol: onChain.erc20.symbol,
    priceFet: null,
    priceUsd: null,
    marketCapFet: null,
    graduated: null,
    progress: null,
    holders: null,
    agentId: null,
    onChainVerified: onChain.hasBytecode,
    explorerUrl: onChain.explorerUrl,
  };
}
