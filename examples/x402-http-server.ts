import { createServer } from "node:http";
import { createX402Gate } from "../src/x402/index.js";

const PAY_TO = process.env.BSC_PAY_TO ?? "0x3333333333333333333333333333333333333333";

const gate = createX402Gate({
  payTo: PAY_TO,
  amount: "0.5",
  asset: "FET",
  network: "bsc-mainnet",
  resource: "/api/agent-insight",
  description: "Pay 0.5 FET on BNB Chain to run a protected agent insight query.",
});

const server = createServer(async (req, res) => {
  if (req.url !== "/api/agent-insight") {
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Not Found" }));
    return;
  }

  const decision = await gate(req.headers);
  if (!decision.allowed) {
    res.writeHead(decision.status, decision.headers);
    res.end(JSON.stringify(decision.body));
    return;
  }

  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(
    JSON.stringify({
      ok: true,
      receipt: decision.verification,
      insight: "Protected BNB Chain agent data unlocked via verified FET x402 payment.",
    })
  );
});

const port = Number(process.env.PORT ?? 4020);
server.listen(port, () => {
  console.log(`x402 BSC FET demo server listening on http://localhost:${port}/api/agent-insight`);
});
