# agentlaunch-mcp

MCP server, CLI, BNB Chain (BSC) preflight verifier, and x402 FET/USDC payment rail for Fetch.ai Agent Launch and autonomous BNB Chain AI agents.

Built by **MeshFrontLab**.

## Why agentlaunch-mcp?

Autonomous AI agents launching tokens or paying for tools on Fetch.ai **Agent Launch** and **BNB Chain (BSC)** need three reusable infrastructure primitives out of the box:

1. **On-Chain Preflight Safety**: Verify contract bytecode, EIP-1967 proxy upgradeability, ERC-20 metadata, and wallet BNB gas + FET liquidity before signing or routing funds.
2. **Dry-Run Launch Planning**: Validate `@fetchai/agent-launch-sdk` `tokenize()` payloads (`agentAddress`, `symbol`, `maxWalletAmount`, `initialBuyAmount`, `chainId`) with strict guardrails so agents never spend live funds without explicit human handoff confirmation.
3. **x402 BNB Chain Monetization**: Gate any HTTP API or MCP tool behind native **FET on BSC** (`0x031b41e504677879370e9dbcf937283a8691fa7f`), **USDC**, or **USDT** payments using HTTP `402 Payment Required` with on-chain `Transfer` receipt verification and replay protection.

## MCP Tools Exposed (`agentlaunch-mcp serve`)

| Tool | Purpose |
|---|---|
| `bsc_preflight_token` | Inspect BSC contract bytecode, EIP-1967 proxy slot, and ERC-20 metadata with `PASS`/`WARN`/`FAIL` verdict |
| `bsc_preflight_wallet` | Check EIP-55 checksum, native BNB gas readiness, and BSC FET/USDC balances |
| `agentlaunch_plan_tokenize` | Validate and build a dry-run-safe `@fetchai/agent-launch-sdk` `tokenize()` payload |
| `agentlaunch_get_token` | Fetch Agent Launch token info with automatic BSC RPC preflight fallback |
| `x402_probe_endpoint` | Read-only pre-pay inspection of any HTTPS x402 endpoint (refuses non-HTTPS remote URLs) |
| `x402_build_challenge` | Generate an x402 HTTP 402 challenge payload and `X-PAYMENT-REQUIRED` header for FET, USDC, or USDT |
| `x402_verify_payment` | Verify an `X-PAYMENT` transaction receipt on BNB Chain with replay protection |
| `bsc_pq_readiness` | Compute deterministic BNB Chain post-quantum readiness (`PASS`/`WARN`/`FAIL`) and NIST FIPS 203/204 receipt payload budgets |

## Quick Start

```bash
npm install
npm run build
npm test
```

### Run as an MCP Server (Claude Desktop, Cursor, Windsurf, ASI:One Bridges)

Add to your MCP client configuration (see `examples/mcp-client-config.json`):

```json
{
  "mcpServers": {
    "agentlaunch-mcp": {
      "command": "node",
      "args": ["/path/to/agentlaunch-mcp/dist/cli/index.js", "serve"]
    }
  }
}
```

### Run via CLI

```bash
# Inspect the official BSC FET contract on BNB Chain Mainnet
node dist/cli/index.js preflight-token 0x031b41e504677879370e9dbcf937283a8691fa7f

# Generate an x402 FET payment challenge on BSC
node dist/cli/index.js x402-challenge --pay-to 0x3333333333333333333333333333333333333333 --amount 1.5 --asset FET --resource /api/preflight

# Validate a dry-run Agent Launch tokenize payload
node dist/cli/index.js plan-tokenize --agent agent1q2kxet3vh0scsf0sm7y2erzz33cve6tv5uk63x64upw5g68kr0chkv7hw50 --name "MeshFront Sentinel" --symbol MFSENT --description "Autonomous BNB Chain preflight and x402 agent."
```

### Use the x402 BSC Middleware in Any Node.js API

See `examples/x402-http-server.ts`:

```ts
import { createX402Gate } from "agentlaunch-mcp/x402";

const gate = createX402Gate({
  payTo: "0xYourEIP55BscAddress",
  amount: "0.5",
  asset: "FET",
  network: "bsc-mainnet",
  resource: "/api/agent-insight",
});
```

## Interactive Browser Playground

Open `web/index.html` locally (or visit GitHub Pages once enabled on the repository) to run live BNB Chain contract preflight checks, generate x402 FET challenges, and validate Agent Launch payloads directly in the browser.

## License

MIT

## Post-Quantum Security & Cryptographic Agility (NIST FIPS 203/204)

This repository ships MeshFrontLab's zero-dependency Post-Quantum security layer (`src/pq/index.ts`) and a machine-readable CycloneDX 1.6 Cryptographic Bill of Materials ([cbom.json](cbom.json)):

- **HNDL Defense (NIST FIPS 203):** Native Node.js 24+ hybrid `X25519+ML-KEM-768` + `HKDF-SHA-256` + `AES-256-GCM` envelope encryption with AAD-bound suite headers and algorithm-downgrade rejection.
- **Hybrid Agile Receipts (NIST FIPS 204 + Hash-Based Fallback):** Dual-signed `Ed25519+ML-DSA-65` and zero-dependency `Ed25519+WOTS+-SHA256` envelopes with 32-byte `SHA3-256` `pqCommitment` anchors and payload-size budget guards.
- **Quantum-Readiness Auditing & CI Verification:** Deterministic `PASS / WARN / FAIL` scoring (BNB Chain EOA/proxy quantum-readiness auditing, hybrid Ed25519+ML-DSA-65 / WOTS+-SHA256 x402 receipt co-signing, and X25519+ML-KEM-768 HNDL envelope encryption, exposed via MCP tool `bsc_pq_readiness`) backed by automated CI round-trip, 1-bit tamper, downgrade, payload-budget, and `cbom.json` validation tests.
