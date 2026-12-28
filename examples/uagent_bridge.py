"""
Fetch.ai uAgents + ASI:One Bridge for agentlaunch-mcp.

Provides both:
1. Standalone CLI helpers for preflight, x402 FET payment challenge generation,
   and on-chain BSC FET payment verification (with replay + confirmation + age guards).
2. A ready-to-run Fetch.ai uAgents protocol handler (PaymentRequest / PaymentProof)
   that activates automatically when `uagents` is installed.

Usage:
    python examples/uagent_bridge.py preflight 0x031b41e504677879370e9dbcf937283a8691fa7f
    python examples/uagent_bridge.py challenge 0x0EAa4D0e6776d78DEB6569c05563F45F22c16Db5 1.5
    python examples/uagent_bridge.py verify 0x<txHash> 0x0EAa4D0e6776d78DEB6569c05563F45F22c16Db5 1.5
"""

import json
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CLI_ENTRY = ROOT / "dist" / "cli" / "index.js"
DEFAULT_REPLAY_FILE = str(ROOT / ".uagent-replay-store.json")


def invoke_agentlaunch_cli(args: list[str]) -> dict:
    """Invoke the built agentlaunch-mcp CLI and return parsed JSON output."""
    proc = subprocess.run(
        ["node", str(CLI_ENTRY), *args],
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.stdout.strip().startswith("{"):
        return json.loads(proc.stdout)
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr.strip() or proc.stdout.strip() or "CLI error")
    return json.loads(proc.stdout)


def verify_bsc_fet_payment(
    tx_hash: str,
    pay_to: str,
    min_amount: str,
    min_confirmations: int = 1,
    max_age_seconds: int = 900,
    replay_file: str = DEFAULT_REPLAY_FILE,
) -> dict:
    """Verify a BSC FET transfer receipt via agentlaunch-mcp with replay protection."""
    return invoke_agentlaunch_cli([
        "x402-verify",
        "--tx",
        tx_hash,
        "--pay-to",
        pay_to,
        "--amount",
        min_amount,
        "--asset",
        "FET",
        "--min-confirmations",
        str(min_confirmations),
        "--max-age",
        str(max_age_seconds),
        "--replay-file",
        replay_file,
    ])


def create_uagent_payment_server(pay_to: str, price_fet: str = "1.0"):
    """Create a Fetch.ai uAgent gating tasks behind verified BSC FET payments."""
    from uagents import Agent, Context, Model  # type: ignore

    class ServiceQuoteRequest(Model):
        resource: str

    class PaymentChallenge(Model):
        status: int
        pay_to: str
        amount_fet: str
        x_payment_required: str

    class PaidTaskRequest(Model):
        resource: str
        tx_hash: str

    class PaidTaskResponse(Model):
        accepted: bool
        reason: str
        result_json: str

    agent = Agent(
        name="agentlaunch_paid_provider",
        seed=os.environ.get("UAGENT_SEED", "meshfrontlab-agentlaunch-demo-seed"),
    )

    @agent.on_message(model=ServiceQuoteRequest)
    async def on_quote(ctx: Context, sender: str, msg: ServiceQuoteRequest):
        ch = invoke_agentlaunch_cli([
            "x402-challenge",
            "--pay-to",
            pay_to,
            "--amount",
            price_fet,
            "--asset",
            "FET",
            "--resource",
            msg.resource,
        ])
        await ctx.send(
            sender,
            PaymentChallenge(
                status=402,
                pay_to=pay_to,
                amount_fet=price_fet,
                x_payment_required=ch["headers"]["X-PAYMENT-REQUIRED"],
            ),
        )

    @agent.on_message(model=PaidTaskRequest)
    async def on_paid_task(ctx: Context, sender: str, msg: PaidTaskRequest):
        verdict = verify_bsc_fet_payment(msg.tx_hash, pay_to, price_fet)
        if not verdict.get("valid"):
            await ctx.send(
                sender,
                PaidTaskResponse(
                    accepted=False,
                    reason=str(verdict.get("reason", "Verification failed")),
                    result_json="{}",
                ),
            )
            return
        await ctx.send(
            sender,
            PaidTaskResponse(
                accepted=True,
                reason="BSC FET payment verified on-chain",
                result_json=json.dumps({"resource": msg.resource, "settlement": verdict}),
            ),
        )

    return agent


def main() -> None:
    if len(sys.argv) < 3:
        print(
            "Usage:\n"
            "  python examples/uagent_bridge.py preflight <token_addr>\n"
            "  python examples/uagent_bridge.py challenge <pay_to> [amount_fet]\n"
            "  python examples/uagent_bridge.py verify <tx_hash> <pay_to> [min_amount_fet]"
        )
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
    elif action == "verify":
        if len(sys.argv) < 4:
            raise ValueError("verify requires <tx_hash> <pay_to> [min_amount_fet]")
        tx_hash = sys.argv[2]
        pay_to = sys.argv[3]
        amount = sys.argv[4] if len(sys.argv) > 4 else "1.0"
        result = verify_bsc_fet_payment(tx_hash, pay_to, amount)
    else:
        raise ValueError(f"Unsupported action: {action}")

    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
