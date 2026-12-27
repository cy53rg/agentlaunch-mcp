import { describe, expect, it, vi } from "vitest";
import { encodeAbiParameters, encodeEventTopics, parseUnits, type Hex, type PublicClient } from "viem";
import { BSC_NETWORKS, ERC20_READ_ABI } from "../src/bsc/constants.js";
import {
  InMemoryReplayStore,
  createX402Challenge,
  createX402Gate,
  parseX402PaymentHeader,
  probeX402Endpoint,
  verifyX402BscPayment,
} from "../src/x402/index.js";

const PAY_TO = "0x3333333333333333333333333333333333333333";
const PAYER = "0x4444444444444444444444444444444444444444";
const TX_HASH = ("0x" + "ab".repeat(32)) as Hex;

function makeTransferReceipt(amountFet: string, to: `0x${string}` = PAY_TO) {
  const topics = encodeEventTopics({
    abi: ERC20_READ_ABI,
    eventName: "Transfer",
    args: { from: PAYER, to },
  });
  const data = encodeAbiParameters([{ type: "uint256" }], [parseUnits(amountFet, 18)]);
  return {
    status: "success" as const,
    blockNumber: 45_000_001n,
    logs: [
      {
        address: BSC_NETWORKS["bsc-mainnet"].tokens.FET,
        topics,
        data,
      },
    ],
  };
}

describe("x402 challenge & header parsing", () => {
  it("builds a valid FET challenge on BSC Mainnet", () => {
    const ch = createX402Challenge({
      payTo: PAY_TO,
      amount: "1.5",
      asset: "FET",
      network: "bsc-mainnet",
      resource: "/api/preflight",
    });

    expect(ch.status).toBe(402);
    expect(ch.requirement.chainId).toBe(56);
    expect(ch.requirement.asset).toBe("FET");
    expect(ch.requirement.maxAmountRequired).toBe(parseUnits("1.5", 18).toString());
    expect(ch.headers["X-PAYMENT-REQUIRED"]).toBeTruthy();
  });

  it("parses base64-encoded X-PAYMENT headers", () => {
    const raw = JSON.stringify({ txHash: TX_HASH, network: "bsc-mainnet", asset: "FET", payer: PAYER });
    const encoded = Buffer.from(raw, "utf-8").toString("base64");
    const proof = parseX402PaymentHeader(encoded);
    expect(proof.txHash).toBe(TX_HASH);
    expect(proof.payer).toBe(PAYER);
  });
});

describe("x402 on-chain verification & replay protection", () => {
  it("accepts a valid FET Transfer receipt once and rejects replay", async () => {
    const replayStore = new InMemoryReplayStore();
    const mockClient = {
      getTransactionReceipt: vi.fn().mockResolvedValue(makeTransferReceipt("2.0")),
    } as unknown as PublicClient;

    const headerValue = Buffer.from(
      JSON.stringify({ txHash: TX_HASH, network: "bsc-mainnet", asset: "FET", payer: PAYER })
    ).toString("base64");

    const first = await verifyX402BscPayment({
      headerValue,
      expectedPayTo: PAY_TO,
      expectedMinAmount: "1.5",
      expectedAsset: "FET",
      expectedNetwork: "bsc-mainnet",
      replayStore,
      client: mockClient,
    });

    expect(first.valid).toBe(true);
    expect(first.amountFormatted).toBe("2");

    const replay = await verifyX402BscPayment({
      headerValue,
      expectedPayTo: PAY_TO,
      expectedMinAmount: "1.5",
      expectedAsset: "FET",
      expectedNetwork: "bsc-mainnet",
      replayStore,
      client: mockClient,
    });

    expect(replay.valid).toBe(false);
    expect(replay.reason).toMatch(/replay/i);
  });

  it("rejects underpayment in ERC-20 Transfer log", async () => {
    const mockClient = {
      getTransactionReceipt: vi.fn().mockResolvedValue(makeTransferReceipt("0.25")),
    } as unknown as PublicClient;

    const headerValue = JSON.stringify({ txHash: TX_HASH, network: "bsc-mainnet", asset: "FET" });
    const res = await verifyX402BscPayment({
      headerValue,
      expectedPayTo: PAY_TO,
      expectedMinAmount: "1.0",
      client: mockClient,
    });

    expect(res.valid).toBe(false);
    expect(res.reason).toMatch(/Insufficient payment/i);
  });

  it("gates HTTP requests cleanly with createX402Gate", async () => {
    const mockClient = {
      getTransactionReceipt: vi.fn().mockResolvedValue(makeTransferReceipt("1.0")),
    } as unknown as PublicClient;

    const gate = createX402Gate({
      payTo: PAY_TO,
      amount: "1.0",
      asset: "FET",
      resource: "/api/analyze",
      client: mockClient,
    });

    const unpaid = await gate({});
    expect(unpaid.allowed).toBe(false);
    if (!unpaid.allowed) {
      expect(unpaid.status).toBe(402);
    }

    const paid = await gate({
      "x-payment": JSON.stringify({ txHash: TX_HASH, network: "bsc-mainnet", asset: "FET" }),
    });
    expect(paid.allowed).toBe(true);
  });
});

describe("probeX402Endpoint", () => {
  it("refuses remote non-HTTPS endpoints before making network requests", async () => {
    const mockFetch = vi.fn();
    const res = await probeX402Endpoint({
      url: "http://example.com/paid",
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(res.safeToPay).toBe(false);
    expect(res.findings[0]?.code).toBe("NON_HTTPS_REFUSED");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("validates a well-formed HTTP 402 challenge", async () => {
    const ch = createX402Challenge({
      payTo: PAY_TO,
      amount: "0.5",
      asset: "FET",
      resource: "/api/v1/quote",
    });
    const mockFetch = vi.fn().mockResolvedValue({
      status: 402,
      json: async () => ch.body,
    });

    const res = await probeX402Endpoint({
      url: "https://agent.example.com/api/v1/quote",
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(res.isX402Challenge).toBe(true);
    expect(res.safeToPay).toBe(true);
    expect(res.acceptsCount).toBe(1);
  });
});
