"""
Fetch.ai uAgents + ASI:One Bridge for agentlaunch-mcp.

Demonstrates how a Python Fetch.ai uAgent registered on Agentverse can invoke
agentlaunch-mcp CLI tools over subprocess to run BNB Chain preflight checks and
generate x402 FET payment challenges before transacting on-chain.

Usage:
    python examples/uagent_bridge.py preflight 0x031b41e504677879370e9dbcf937283a8691fa7f
    python examples/uagent_bridge.py challenge 0x0EAa4D0e6776d78DEB6569c05563F45F22c16Db5 1.5
"""

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CLI_ENTRY = ROOT / "dist" / "cli" / "index.js"


def invoke_agentlaunch_cli(args: list[str]) -> dict:
    """Invoke the built agentlaunch-mcp CLI and return parsed JSON output."""
    proc = subprocess.run(
        ["node", str(CLI_ENTRY), *args],
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr.strip() or proc.stdout.strip() or "CLI error")
    return json.loads(proc.stdout)


def main() -> None:
    if len(sys.argv) < 3:
        print("Usage: python examples/uagent_bridge.py <preflight|challenge> <args...>")
        sys.exit(1)

    action = sys.argv[1]
    if action == "preflight":
        result = invoke_agentlaunch_cli(["preflight-token", sys.argv[2]])
    elif action == "challenge":
        pay_to = sys.argv[2]
        amount = sys.argv[3] if len(sys.argv) > 3 else "1.0"
        result = invoke_agentlaunch_cli([
            "x402-challenge",
            "--pay-to",
            pay_to,
            "--amount",
            amount,
            "--asset",
            "FET",
            "--resource",
            "/uagent/task",
        ])
    else:
        raise ValueError(f"Unsupported action: {action}")

    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
