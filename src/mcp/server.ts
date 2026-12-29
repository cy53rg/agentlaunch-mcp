import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { preflightToken, preflightWallet } from "../bsc/index.js";
import { AgentLaunchCategorySchema, fetchAgentLaunchToken, planTokenize } from "../launch/index.js";
import { evaluatePqReadiness } from "../pq/index.js";
import {
  InMemoryReplayStore,
  createX402Challenge,
  probeX402Endpoint,
  verifyX402BscPayment,
} from "../x402/index.js";

const BscNetworkEnum = z.enum(["bsc-mainnet", "bsc-testnet"]);
const X402AssetEnum = z.enum(["FET", "USDC", "USDT"]);

export function createAgentLaunchMcpServer() {
  const server = new McpServer({
    name: "agentlaunch-mcp",
    version: "0.1.0",
  });

  const replayStore = new InMemoryReplayStore();

  server.tool(
    "bsc_preflight_token",
    "Inspect a BNB Chain (BSC) contract or token address for bytecode, EIP-1967 upgradeable proxy risk, and ERC-20 metadata before interacting.",
    {
      address: z.string().describe("EVM contract or token address on BNB Chain"),
      network: BscNetworkEnum.optional().describe("Target network (default: bsc-mainnet)"),
      rpcUrl: z.string().url().optional().describe("Optional custom BNB Chain JSON-RPC URL"),
    },
    async ({ address, network, rpcUrl }) => {
      const result = await preflightToken({ address, network, rpcUrl });
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.tool(
    "bsc_preflight_wallet",
    "Check a BNB Chain wallet EIP-55 checksum, native BNB gas balance, BSC FET balance, and USDC balance for Agent Launch readiness.",
    {
      address: z.string().describe("EVM wallet address to inspect"),
      network: BscNetworkEnum.optional().describe("Target network (default: bsc-mainnet)"),
      minBnb: z.string().optional().describe("Minimum BNB required for gas (default: 0.005)"),
      minFet: z.string().optional().describe("Minimum FET balance threshold (default: 1)"),
      rpcUrl: z.string().url().optional().describe("Optional custom BNB Chain JSON-RPC URL"),
    },
    async ({ address, network, minBnb, minFet, rpcUrl }) => {
      const result = await preflightWallet({ address, network, minBnb, minFet, rpcUrl });
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.tool(
    "agentlaunch_plan_tokenize",
    "Validate and build a dry-run-safe Fetch.ai Agent Launch tokenize() payload for BNB Chain without broadcasting or spending funds.",
    {
      agentAddress: z.string().describe("Fetch.ai Agentverse address (agent1...) or EVM address"),
      name: z.string().describe("Token name (2 to 48 characters)"),
      symbol: z.string().describe("Uppercase alphanumeric token ticker (2 to 12 chars)"),
      description: z.string().describe("Concise description of the AI agent and token utility"),
      image: z.string().url().optional().describe("Optional HTTPS image URL for token logo"),
      chainId: z.union([z.literal(56), z.literal(97)]).optional().describe("56 (BSC Mainnet) or 97 (BSC Testnet)"),
      maxWalletAmount: z.number().optional().describe("Optional max wallet percentage cap (1 to 100)"),
      initialBuyAmount: z.number().optional().describe("Optional initial FET buy amount"),
      category: AgentLaunchCategorySchema.optional().describe("Agent Launch category"),
      dryRun: z.boolean().optional().describe("Keep true to enforce dry-run planning without live execution"),
    },
    async (args) => {
      const result = planTokenize(args);
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.tool(
    "agentlaunch_get_token",
    "Fetch Fetch.ai Agent Launch token metadata with automatic BNB Chain RPC verification fallback.",
    {
      address: z.string().describe("Deployed agent token contract address on BNB Chain"),
      network: BscNetworkEnum.optional().describe("Target network (default: bsc-mainnet)"),
      rpcUrl: z.string().url().optional().describe("Optional custom BNB Chain JSON-RPC URL"),
    },
    async ({ address, network, rpcUrl }) => {
      const result = await fetchAgentLaunchToken({ address, network, rpcUrl });
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.tool(
    "x402_probe_endpoint",
    "Perform a read-only pre-pay inspection of an HTTPS x402 endpoint without signing or sending any payment.",
    {
      url: z.string().url().describe("HTTPS x402 endpoint URL to inspect"),
    },
    async ({ url }) => {
      const result = await probeX402Endpoint({ url });
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.tool(
    "x402_build_challenge",
    "Build an x402 HTTP 402 Payment Required challenge payload and header for FET, USDC, or USDT on BNB Chain.",
    {
      payTo: z.string().describe("Recipient EVM address on BNB Chain"),
      amount: z.string().describe("Human-readable token amount (e.g. 0.5)"),
      asset: X402AssetEnum.optional().describe("Settlement asset: FET, USDC, or USDT (default: FET)"),
      network: BscNetworkEnum.optional().describe("Target network (default: bsc-mainnet)"),
      resource: z.string().describe("Protected API path or MCP tool URI"),
      description: z.string().optional().describe("Optional human-readable payment description"),
      maxTimeoutSeconds: z.number().int().positive().optional().describe("Challenge validity window in seconds"),
    },
    async (args) => {
      const result = createX402Challenge(args);
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.tool(
    "x402_verify_payment",
    "Verify a base64 or JSON X-PAYMENT proof on BNB Chain against an expected recipient, minimum FET/USDC/USDT amount, and replay protection store.",
    {
      headerValue: z.string().describe("Raw JSON or base64-encoded X-PAYMENT header value"),
      expectedPayTo: z.string().describe("Expected recipient BSC address"),
      expectedMinAmount: z.string().describe("Minimum required token amount (human-readable)"),
      expectedAsset: X402AssetEnum.optional().describe("Expected settlement asset (default: FET)"),
      expectedNetwork: BscNetworkEnum.optional().describe("Expected network (default: bsc-mainnet)"),
      rpcUrl: z.string().url().optional().describe("Optional custom BNB Chain JSON-RPC URL"),
    },
    async (args) => {
      const result = await verifyX402BscPayment({ ...args, replayStore });
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.tool(
    "bsc_pq_readiness",
    "Evaluate post-quantum readiness for a BNB Chain account, launchpad admin key, or x402 payment verifier and return a deterministic PASS/WARN/FAIL score, findings, and migration guidance.",
    {
      address: z.string().optional(),
      chain: z.string().default("bsc-mainnet"),
      outboundTxCount: z.number().int().nonnegative().default(0),
      isSmartAccount: z.boolean().default(false),
      staticUpgradeAdmin: z.boolean().default(false),
      hardcodedEcrecoverOrBn254: z.boolean().default(false),
      hasHybridReceipts: z.boolean().default(false),
      hasCbom: z.boolean().default(false),
      tlsHybridKex: z.boolean().default(false),
    },
    async (args) => {
      const result = evaluatePqReadiness({ ...args, chain: args.chain ?? "bsc-mainnet" });
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  return server;
}

export async function startStdioMcpServer(): Promise<void> {
  const server = createAgentLaunchMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

const isDirectRun =
  typeof process !== "undefined" &&
  process.argv[1] !== undefined &&
  (process.argv[1].endsWith("server.js") || process.argv[1].endsWith("server.ts"));

if (isDirectRun) {
  startStdioMcpServer().catch((err) => {
    console.error("agentlaunch-mcp server failed:", err);
    process.exit(1);
  });
}
