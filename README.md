# agentlaunch-mcp

MCP server, CLI, BNB Chain (BSC) preflight verifier, and x402 FET/USDC payment middleware for Fetch.ai Agent Launch and autonomous BNB Chain agents.

Built by [MeshFrontLab](https://github.com/MeshFrontLab).

## What It Does

1. **BSC Preflight Verifier (`src/bsc/`)**: Inspects BNB Chain Mainnet (`56`) and Testnet (`97`) contracts, bytecode presence, EIP-1967 proxy slots, ERC-20 token metadata, and wallet BNB/FET gas and fee readiness before an agent signs or spends funds.
2. **Agent Launch Planner & SDK Bridge (`src/launch/`)**: Validates Fetch.ai Agent Launch `tokenize` payloads (symbol, `maxWalletAmount`, `initialBuyAmount`, `chainId`, `agentAddress`), enforces dry-run defaults, and exposes live token lookup helpers compatible with `@fetchai/agent-launch-sdk`.
3. **x402 BSC Payment Rail (`src/x402/`)**: Reusable HTTP `402 Payment Required` challenge builder, framework-agnostic middleware, replay guard, and on-chain BSC `Transfer` log verifier supporting native **FET on BSC** (`0x031b41e504677879370e9dbcf937283a8691fa7f`), **USDC**, and **USDT**.
4. **MCP Server & CLI (`src/mcp/`, `src/cli/`)**: Exposes typed stdio MCP tools for Claude Desktop, Cursor, Windsurf, ASI:One/Agentverse bridges, and standalone CLI usage.

## Quick Start

```bash
npm install
npm run build
npm test
```

## License

MIT
