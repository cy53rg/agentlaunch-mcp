# Questbook Application Pack: Agent Launch Flash Grants (Domain B)

Target Program: **Agent Launch Flash Grants** (Questbook ID `6a20159722bc41779bac6752`)
Domain: **Domain B: Agent Infrastructure & Tooling**
Recommended Ask: **$2,500 USD (paid in FET on BNB Chain)**
Structure: **Flash Grant (1 Milestone)**

---

## Form Fields (Ready to Copy-Paste)

### 1. Applicant Name / Team & Public Links
- **Builder / Team:** MeshFrontLab
- **GitHub:** `https://github.com/cy53rg`
- **Public Artifact Repo:** `https://github.com/cy53rg/agentlaunch-mcp`
- **X (Twitter):** `@o_optiq` (`https://x.com/o_optiq`)
- **BSC Payout Wallet (EIP-55 Checksummed):** `0x0EAa4D0e6776d78DEB6569c05563F45F22c16Db5`
- **Live Browser Playground (GitHub Pages):** `https://cy53rg.github.io/agentlaunch-mcp/`

### 2. Domain
`Domain B: Agent Infrastructure & Tooling`

### 3. Project Title
`agentlaunch-mcp: Open-Source MCP Server, BSC Preflight Verifier & x402 FET Payment Rail for Agent Launch`

### 4. One-Paragraph Description
`agentlaunch-mcp` is a post-quantum hardened, open-source, MIT-licensed TypeScript MCP server, CLI, and reusable SDK (`viem` + `@modelcontextprotocol/sdk` + `zod`) built specifically as the security preflight and monetization layer complementing Fetch.ai's official Agent Launch toolkit on BNB Chain. It ships five composable primitives already working and tested today: (1) on-chain BNB Chain preflight verification (`bsc_preflight_token`, `bsc_preflight_wallet`) checking bytecode, EIP-1967 upgradeable proxy slots, ERC-20 metadata, and BNB gas + FET balances; (2) live `https://agent-launch.ai/api/tokens` bonding-curve inspection plus dry-run-safe `@fetchai/agent-launch-sdk` `tokenize()` payload validation; (3) a reusable x402 HTTP 402 payment rail (`createX402Gate`, `withX402Bsc`, `verifyX402BscPayment`, crash-safe `FileReplayStore`) with `minConfirmations` and `maxTxAgeSeconds` anti-stale-tx guards supporting FET (`0x031b41e504677879370e9dbcf937283a8691fa7f`), USDC, and USDT; (4) a Python Fetch.ai `uAgents` payment server + CLI verifier (`examples/uagent_bridge.py` + `agentlaunch-mcp x402-verify`); and (5) a Post-Quantum Security Layer (`src/pq/index.ts`, `cbom.json`, `bsc_pq_readiness` MCP tool) providing NIST FIPS 203 (`X25519+ML-KEM-768` + `AES-256-GCM`) HNDL encryption, hybrid NIST FIPS 204 (`Ed25519+ML-DSA-65`) + `WOTS+-SHA256` receipt co-signing, and CI-verified tamper/downgrade/budget tests.

### 5. Working Artifact & Proof of Execution
- **Public GitHub Repo (with SSH-signed incremental commit history & green GitHub Actions CI):** `https://github.com/cy53rg/agentlaunch-mcp`
- **Automated Tests:** 20 Vitest unit and end-to-end tests passing across BSC preflight, live `agent-launch.ai/api/tokens` + dry-run planning, x402 challenge/receipt verification with confirmation & age guards, crash-safe `FileReplayStore` persistence across restarts, `withX402Bsc` Web Fetch/Next.js/Hono handler gating, and real `InMemoryTransport` MCP execution across all 7 tools (`npm test`).
- **Interactive Browser Playground:** `https://cy53rg.github.io/agentlaunch-mcp/` (live BNB Chain JSON-RPC preflight + x402 FET challenge builder + dry-run tokenize planner + live BSC x402 FET Receipt Verifier, deployed green via GitHub Pages).
- **Runnable Multi-Language Examples:** `examples/mcp-client-config.json` (Claude/Cursor/Windsurf), `examples/x402-http-server.ts` (Node.js HTTP), and `examples/uagent_bridge.py` (Python Fetch.ai `uAgents` `ServiceQuoteRequest` / `PaidTaskRequest` payment handler + CLI preflight/challenge/verify bridge).

### 6. Specific Amount Requested & Itemized Use of Funds ($2,500 USD in FET)
- **$1,000:** Publish `agentlaunch-mcp` v1.0 to npm + register in public MCP directories + add live `@fetchai/agent-launch-sdk` execution adapter and BSC Testnet integration suite.
- **$900:** Extend the x402 BSC payment rail with Redis/SQLite persistent replay storage, Express/Hono/Next.js middleware adapters, and a Python `uagents-adapter` bridge so Fetch.ai `uAgents` and ASI:One agents can consume paid MCP tools natively.
- **$600:** Hosted public demo deployment, developer documentation, and end-to-end video walkthrough showing an AI agent running preflight, launching a token via handoff link, and settling an x402 FET tool call on BNB Chain.

### 7. Milestone (Single Milestone for Flash Grant)
- **Milestone 1 Title:** `v1.0 npm Release, Live Agentverse/ASI:One Bridge & Public x402 BSC Demo`
- **Target Date:** `2027-01-10` (14 days from submission)
- **Concrete Deliverables:**
  1. Published `agentlaunch-mcp` npm package (`npx -y agentlaunch-mcp serve`) with green CI on Node 20 and 22.
  2. Verified BSC Mainnet/Testnet x402 FET settlement demo and live hosted playground URL.
  3. Copy-paste integration templates for Claude Desktop, Cursor, Express/Node HTTP servers, and Fetch.ai `uAgents` / ASI:One.
- **KPIs:** npm package published, GitHub Actions CI green, public playground live, integration templates verified on BSC.
