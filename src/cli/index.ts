#!/usr/bin/env node
import { preflightToken, preflightWallet, type BscNetwork } from "../bsc/index.js";
import { planTokenize, type TokenizeRequest } from "../launch/index.js";
import { startStdioMcpServer } from "../mcp/server.js";
import {
  FileReplayStore,
  createX402Challenge,
  probeX402Endpoint,
  verifyX402BscPayment,
  type X402Asset,
} from "../x402/index.js";

function parseFlags(args: string[]): { positional: string[]; flags: Record<string, string> } {
  const positional: string[] = [];
  const flags: Record<string, string> = {};
  for (let i = 0; i < args.length; i += 1) {
    const token = args[i];
    if (!token) continue;
    if (token.startsWith("--")) {
      const key = token.slice(2);
      const next = args[i + 1];
      if (next !== undefined && !next.startsWith("--")) {
        flags[key] = next;
        i += 1;
      } else {
        flags[key] = "true";
      }
    } else {
      positional.push(token);
    }
  }
  return { positional, flags };
}

function printHelp(): void {
  console.log(`agentlaunch-mcp v0.1.0
MCP server, CLI, BSC preflight verifier, and x402 FET/USDC payment rail for Fetch.ai Agent Launch.

Usage:
  agentlaunch-mcp serve
      Start the stdio Model Context Protocol (MCP) server.

  agentlaunch-mcp preflight-token <address> [--network bsc-mainnet|bsc-testnet] [--rpc <url>]
      Inspect BNB Chain contract bytecode, EIP-1967 proxy slot, and ERC-20 metadata.

  agentlaunch-mcp preflight-wallet <address> [--network bsc-mainnet|bsc-testnet] [--min-bnb 0.005] [--min-fet 1] [--rpc <url>]
      Check wallet checksum, BNB gas readiness, and FET/USDC balances.

  agentlaunch-mcp plan-tokenize --agent <addr> --name <name> --symbol <SYM> --description <desc> [--chain 56|97]
      Validate and output a dry-run-safe @fetchai/agent-launch-sdk tokenize() payload.

  agentlaunch-mcp probe-x402 <https-url>
      Perform a read-only pre-pay probe of an x402 endpoint.

  agentlaunch-mcp x402-challenge --pay-to <addr> --amount <num> [--asset FET|USDC|USDT] [--network bsc-mainnet|bsc-testnet] [--resource <path>]
      Generate an HTTP 402 x402 payment challenge for BNB Chain settlement.

  agentlaunch-mcp x402-verify --tx <hash> --pay-to <addr> --amount <num> [--asset FET|USDC|USDT] [--network bsc-mainnet|bsc-testnet] [--min-confirmations <n>] [--max-age <sec>] [--replay-file <path>]
      Verify an on-chain BSC ERC-20 Transfer receipt with replay, confirmation, and freshness guards.
`);
}

async function main(): Promise<void> {
  const [, , command, ...rest] = process.argv;

  if (!command || command === "serve") {
    await startStdioMcpServer();
    return;
  }

  if (command === "--help" || command === "-h" || command === "help") {
    printHelp();
    return;
  }

  const { positional, flags } = parseFlags(rest);
  const network = (flags.network === "bsc-testnet" ? "bsc-testnet" : "bsc-mainnet") as BscNetwork;

  if (command === "preflight-token") {
    const address = positional[0] ?? flags.address;
    if (!address) {
      throw new Error("Missing required <address> argument.");
    }
    const result = await preflightToken({ address, network, rpcUrl: flags.rpc });
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (command === "preflight-wallet") {
    const address = positional[0] ?? flags.address;
    if (!address) {
      throw new Error("Missing required <address> argument.");
    }
    const result = await preflightWallet({
      address,
      network,
      minBnb: flags["min-bnb"],
      minFet: flags["min-fet"],
      rpcUrl: flags.rpc,
    });
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (command === "plan-tokenize") {
    const payload: TokenizeRequest = {
      agentAddress: flags.agent ?? "",
      name: flags.name ?? "",
      symbol: flags.symbol ?? "",
      description: flags.description ?? "",
      image: flags.image,
      chainId: flags.chain === "97" ? 97 : 56,
      maxWalletAmount: flags["max-wallet"] ? Number(flags["max-wallet"]) : undefined,
      initialBuyAmount: flags["initial-buy"] ? Number(flags["initial-buy"]) : undefined,
      category: (flags.category as TokenizeRequest["category"]) ?? "infrastructure",
      dryRun: flags["dry-run"] !== "false",
    };
    const result = planTokenize(payload);
    console.log(JSON.stringify(result, null, 2));
    if (!result.valid) process.exitCode = 1;
    return;
  }

  if (command === "probe-x402") {
    const url = positional[0] ?? flags.url;
    if (!url) {
      throw new Error("Missing required <https-url> argument.");
    }
    const result = await probeX402Endpoint({ url });
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (command === "x402-challenge") {
    const payTo = flags["pay-to"];
    const amount = flags.amount;
    if (!payTo || !amount) {
      throw new Error("Missing required --pay-to and --amount flags.");
    }
    const asset = (flags.asset === "USDC" || flags.asset === "USDT" ? flags.asset : "FET") as X402Asset;
    const result = createX402Challenge({
      payTo,
      amount,
      asset,
      network,
      resource: flags.resource ?? "/api/agent-task",
      description: flags.description,
    });
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (command === "x402-verify") {
    const txHash = flags.tx ?? positional[0];
    const payTo = flags["pay-to"];
    const amount = flags.amount;
    if (!txHash || !payTo || !amount) {
      throw new Error("Missing required --tx, --pay-to, and --amount flags.");
    }
    const asset = (flags.asset === "USDC" || flags.asset === "USDT" ? flags.asset : "FET") as X402Asset;
    const headerValue = JSON.stringify({ txHash, network, asset, payer: flags.payer });
    const replayStore = flags["replay-file"] ? new FileReplayStore(flags["replay-file"]) : undefined;
    const result = await verifyX402BscPayment({
      headerValue,
      expectedPayTo: payTo,
      expectedMinAmount: amount,
      expectedAsset: asset,
      expectedNetwork: network,
      minConfirmations: flags["min-confirmations"] ? Number(flags["min-confirmations"]) : undefined,
      maxTxAgeSeconds: flags["max-age"] ? Number(flags["max-age"]) : undefined,
      replayStore,
      rpcUrl: flags.rpc,
    });
    console.log(JSON.stringify(result, null, 2));
    if (!result.valid) process.exitCode = 1;
    return;
  }

  throw new Error(`Unknown command: ${command}. Run 'agentlaunch-mcp --help' for usage.`);
}

main().catch((err) => {
  console.error(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }, null, 2));
  process.exit(1);
});
