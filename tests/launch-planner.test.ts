import { describe, expect, it, vi } from "vitest";
import { fetchAgentLaunchToken, planTokenize } from "../src/launch/index.js";

const VALID_FETCH_AGENT = "agent1q2kxet3vh0scsf0sm7y2erzz33cve6tv5uk63x64upw5g68kr0chkv7hw50";

describe("Agent Launch planTokenize", () => {
  it("validates a well-formed dry-run payload for BSC Mainnet", () => {
    const plan = planTokenize({
      agentAddress: VALID_FETCH_AGENT,
      name: "MeshFront Sentinel",
      symbol: "MFSENT",
      description: "Autonomous BNB Chain preflight and x402 verification agent.",
      chainId: 56,
      maxWalletAmount: 2,
      initialBuyAmount: 250,
      category: "infrastructure",
    });

    expect(plan.valid).toBe(true);
    expect(plan.dryRun).toBe(true);
    expect(plan.network).toBe("bsc-mainnet");
    expect(plan.sdkPayload.symbol).toBe("MFSENT");
    expect(plan.findings.some((f) => f.code === "DRY_RUN_SAFEGUARD")).toBe(true);
  });

  it("rejects lowercase symbols and invalid agent addresses", () => {
    const plan = planTokenize({
      agentAddress: "bad-agent",
      name: "Broken",
      symbol: "bad",
      description: "Too short",
    });

    expect(plan.valid).toBe(false);
    expect(plan.findings.some((f) => f.severity === "fail")).toBe(true);
  });

  it("warns on high maxWalletAmount concentration", () => {
    const plan = planTokenize({
      agentAddress: VALID_FETCH_AGENT,
      name: "Whale Agent",
      symbol: "WHALE",
      description: "Test agent with high wallet cap to trigger warning.",
      maxWalletAmount: 20,
    });

    expect(plan.valid).toBe(true);
    expect(plan.findings.some((f) => f.code === "HIGH_MAX_WALLET_PERCENT")).toBe(true);
  });
});

describe("fetchAgentLaunchToken", () => {
  it("returns API metadata when Agent Launch API responds 200", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        name: "Demo Agent Token",
        symbol: "DEMO",
        price_fet: "0.015",
        market_cap_fet: "15000",
        graduated: false,
      }),
    }) as unknown as typeof fetch;

    const res = await fetchAgentLaunchToken({
      address: "0x031b41e504677879370e9dbcf937283a8691fa7f",
      fetchImpl: mockFetch,
    });

    expect(res.source).toBe("agentlaunch-api");
    expect(res.symbol).toBe("DEMO");
    expect(res.priceFet).toBe("0.015");
    expect(res.graduated).toBe(false);
  });
});
