import { describe, expect, it, vi } from "vitest";
import type { PublicClient } from "viem";
import { preflightToken, preflightWallet } from "../src/bsc/index.js";

const FET_BSC = "0x031b41e504677879370e9dbcf937283a8691fa7f";
const TEST_WALLET = "0x1111111111111111111111111111111111111111";

describe("BSC preflightToken", () => {
  it("returns FAIL when address has no bytecode (EOA)", async () => {
    const mockClient = {
      getBytecode: vi.fn().mockResolvedValue(undefined),
    } as unknown as PublicClient;

    const res = await preflightToken({ address: TEST_WALLET, client: mockClient });
    expect(res.hasBytecode).toBe(false);
    expect(res.verdict).toBe("FAIL");
    expect(res.findings[0]?.code).toBe("NO_BYTECODE");
  });

  it("returns PASS for a standard non-proxy ERC-20 contract", async () => {
    const mockClient = {
      getBytecode: vi.fn().mockResolvedValue("0x6080604052"),
      getStorageAt: vi.fn().mockResolvedValue("0x" + "0".repeat(64)),
      readContract: vi.fn().mockImplementation(({ functionName }: { functionName: string }) => {
        if (functionName === "name") return Promise.resolve("Fetch.ai");
        if (functionName === "symbol") return Promise.resolve("FET");
        if (functionName === "decimals") return Promise.resolve(18);
        if (functionName === "totalSupply") return Promise.resolve(1_000_000n * 10n ** 18n);
        return Promise.resolve(null);
      }),
    } as unknown as PublicClient;

    const res = await preflightToken({ address: FET_BSC, client: mockClient });
    expect(res.verdict).toBe("PASS");
    expect(res.hasBytecode).toBe(true);
    expect(res.isEip1967Proxy).toBe(false);
    expect(res.erc20.symbol).toBe("FET");
    expect(res.erc20.totalSupplyFormatted).toBe("1000000");
  });

  it("returns WARN when EIP-1967 proxy implementation slot is set", async () => {
    const implSlot = "0x" + "0".repeat(24) + "2222222222222222222222222222222222222222";
    const mockClient = {
      getBytecode: vi.fn().mockResolvedValue("0x6080604052"),
      getStorageAt: vi.fn().mockResolvedValue(implSlot),
      readContract: vi.fn().mockImplementation(({ functionName }: { functionName: string }) => {
        if (functionName === "name") return Promise.resolve("AgentToken");
        if (functionName === "symbol") return Promise.resolve("AGT");
        if (functionName === "decimals") return Promise.resolve(18);
        if (functionName === "totalSupply") return Promise.resolve(10n ** 24n);
        return Promise.resolve(null);
      }),
    } as unknown as PublicClient;

    const res = await preflightToken({ address: FET_BSC, client: mockClient });
    expect(res.isEip1967Proxy).toBe(true);
    expect(res.implementationAddress).toBe("0x2222222222222222222222222222222222222222");
    expect(res.verdict).toBe("WARN");
    expect(res.findings.some((f) => f.code === "EIP1967_PROXY")).toBe(true);
  });

  it("throws on malformed EVM address", async () => {
    await expect(preflightToken({ address: "not-an-address" })).rejects.toThrow(/Invalid EVM address/);
  });
});

describe("BSC preflightWallet", () => {
  it("reports PASS when BNB gas and FET balances meet thresholds", async () => {
    const mockClient = {
      getBalance: vi.fn().mockResolvedValue(5n * 10n ** 16n), // 0.05 BNB
      getBytecode: vi.fn().mockResolvedValue(undefined),
      readContract: vi.fn().mockResolvedValue(25n * 10n ** 18n), // 25 FET & 25 USDC
    } as unknown as PublicClient;

    const res = await preflightWallet({ address: TEST_WALLET, client: mockClient });
    expect(res.gasReady).toBe(true);
    expect(res.fetReady).toBe(true);
    expect(res.verdict).toBe("PASS");
  });

  it("reports WARN when BNB gas is below minimum", async () => {
    const mockClient = {
      getBalance: vi.fn().mockResolvedValue(1n * 10n ** 14n), // 0.0001 BNB
      getBytecode: vi.fn().mockResolvedValue(undefined),
      readContract: vi.fn().mockResolvedValue(0n),
    } as unknown as PublicClient;

    const res = await preflightWallet({ address: TEST_WALLET, client: mockClient });
    expect(res.gasReady).toBe(false);
    expect(res.fetReady).toBe(false);
    expect(res.verdict).toBe("WARN");
    expect(res.findings.some((f) => f.code === "LOW_BNB_GAS")).toBe(true);
  });
});
