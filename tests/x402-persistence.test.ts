import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { encodeAbiParameters, encodeEventTopics, parseUnits, type Hex, type PublicClient } from "viem";
import { BSC_NETWORKS, ERC20_READ_ABI } from "../src/bsc/constants.js";
import { FileReplayStore, withX402Bsc } from "../src/x402/index.js";

const PAY_TO = "0x0EAa4D0e6776d78DEB6569c05563F45F22c16Db5";
const PAYER = "0x4444444444444444444444444444444444444444";
const TX_HASH = ("0x" + "cd".repeat(32)) as Hex;

function makeReceipt(amountFet: string) {
  const topics = encodeEventTopics({
    abi: ERC20_READ_ABI,
    eventName: "Transfer",
    args: { from: PAYER, to: PAY_TO },
  });
  const data = encodeAbiParameters([{ type: "uint256" }], [parseUnits(amountFet, 18)]);
  return {
    status: "success" as const,
    blockNumber: 46_000_001n,
    logs: [
      {
        address: BSC_NETWORKS["bsc-mainnet"].tokens.FET,
        topics,
        data,
      },
    ],
  };
}

describe("FileReplayStore & withX402Bsc Fetch handler", () => {
  it("persists consumed tx hashes across store restarts", () => {
    const dir = mkdtempSync(join(tmpdir(), "x402-replay-"));
    const storeFile = join(dir, "replay.json");
    try {
      const store1 = new FileReplayStore(storeFile);
      expect(store1.has(TX_HASH)).toBe(false);
      store1.consume(TX_HASH);
      expect(store1.has(TX_HASH)).toBe(true);

      // Simulate process restart by instantiating a fresh store on the same file
      const store2 = new FileReplayStore(storeFile);
      expect(store2.has(TX_HASH)).toBe(true);
      expect(store2.size()).toBe(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("gates standard Fetch API handlers (402 unpaid -> 200 paid -> 402 replay)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "x402-fetch-"));
    const storeFile = join(dir, "replay.json");
    try {
      const replayStore = new FileReplayStore(storeFile);
      const mockClient = {
        getTransactionReceipt: vi.fn().mockResolvedValue(makeReceipt("1.0")),
      } as unknown as PublicClient;

      const protectedGet = withX402Bsc(
        {
          payTo: PAY_TO,
          amount: "1.0",
          asset: "FET",
          network: "bsc-mainnet",
          resource: "/api/v1/protected",
          replayStore,
          client: mockClient,
        },
        (_req, verification) =>
          new Response(JSON.stringify({ ok: true, txHash: verification.txHash }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
      );

      // 1. Unpaid request receives 402 challenge
      const unpaid = await protectedGet(new Request("https://example.com/api/v1/protected"));
      expect(unpaid.status).toBe(402);
      expect(unpaid.headers.get("X-PAYMENT-REQUIRED")).toBeTruthy();

      // 2. Paid request succeeds 200
      const proofHeader = Buffer.from(
        JSON.stringify({ txHash: TX_HASH, network: "bsc-mainnet", asset: "FET", payer: PAYER })
      ).toString("base64");
      const paid = await protectedGet(
        new Request("https://example.com/api/v1/protected", {
          headers: { "x-payment": proofHeader },
        })
      );
      expect(paid.status).toBe(200);
      const body = (await paid.json()) as { ok: boolean; txHash: string };
      expect(body.ok).toBe(true);
      expect(body.txHash).toBe(TX_HASH);

      // 3. Replayed tx hash is rejected with 402
      const replay = await protectedGet(
        new Request("https://example.com/api/v1/protected", {
          headers: { "x-payment": proofHeader },
        })
      );
      expect(replay.status).toBe(402);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
