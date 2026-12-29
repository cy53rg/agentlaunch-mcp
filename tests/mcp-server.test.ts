import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createAgentLaunchMcpServer } from "../src/mcp/server.js";

function parseToolJson(result: unknown): Record<string, unknown> {
  const content = (result as { content?: Array<{ type: string; text?: string }> }).content ?? [];
  const text = content.find((c) => c.type === "text")?.text ?? "{}";
  return JSON.parse(text) as Record<string, unknown>;
}

describe("agentlaunch-mcp server end-to-end", () => {
  it("lists all 8 tools and executes real dry-run planning, x402 challenges, PQ readiness, and SSRF guard over InMemoryTransport", async () => {
    const server = createAgentLaunchMcpServer();
    const client = new Client({ name: "agentlaunch-test", version: "1.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name).sort();
    expect(names).toEqual([
      "agentlaunch_get_token",
      "agentlaunch_plan_tokenize",
      "bsc_pq_readiness",
      "bsc_preflight_token",
      "bsc_preflight_wallet",
      "x402_build_challenge",
      "x402_probe_endpoint",
      "x402_verify_payment",
    ]);

    const planRes = parseToolJson(
      await client.callTool({
        name: "agentlaunch_plan_tokenize",
        arguments: {
          agentAddress: "agent1q2kxet3vh0scsf0sm7y2erzz33cve6tv5uk63x64upw5g68kr0chkv7hw50",
          name: "MeshFront Sentinel",
          symbol: "MFSENT",
          description: "Autonomous BNB Chain preflight and x402 payment rail agent.",
          chainId: 56,
          dryRun: true,
        },
      }),
    );
    expect(planRes.valid).toBe(true);
    expect(planRes.dryRun).toBe(true);

    const chRes = parseToolJson(
      await client.callTool({
        name: "x402_build_challenge",
        arguments: {
          payTo: "0x0EAa4D0e6776d78DEB6569c05563F45F22c16Db5",
          amount: "1.5",
          asset: "FET",
          network: "bsc-mainnet",
          resource: "/api/agent-insight",
        },
      }),
    );
    expect(chRes.status).toBe(402);

    const ssrfRes = parseToolJson(
      await client.callTool({
        name: "x402_probe_endpoint",
        arguments: { url: "http://example.com/paid" },
      }),
    );
    expect(ssrfRes.safeToPay).toBe(false);

    const pqRes = parseToolJson(
      await client.callTool({
        name: "bsc_pq_readiness",
        arguments: { isSmartAccount: true, hasHybridReceipts: true, hasCbom: true, tlsHybridKex: true },
      }),
    );
    expect(pqRes.chain).toBe("bsc-mainnet");
    expect(pqRes.pqReadiness).toBe("PASS");

    await client.close();
    await server.close();
  });
});
