import type { PublicClient } from "viem";
import type { BscNetwork } from "../bsc/constants.js";
import { InMemoryReplayStore, type ReplayStore } from "./replay.js";
import type { X402Asset, X402ChallengeResponse, X402VerificationResult } from "./types.js";
import { createX402Challenge, verifyX402BscPayment } from "./verifier.js";

export interface X402GateConfig {
  payTo: string;
  amount: string;
  asset?: X402Asset;
  network?: BscNetwork;
  resource: string;
  description?: string;
  maxTimeoutSeconds?: number;
  replayStore?: ReplayStore;
  rpcUrl?: string;
  client?: PublicClient;
}

export type X402GateDecision =
  | {
      allowed: true;
      verification: X402VerificationResult;
    }
  | {
      allowed: false;
      status: 402;
      headers: Record<string, string>;
      body: X402ChallengeResponse;
      reason: string;
    };

export function createX402Gate(config: X402GateConfig) {
  const replayStore = config.replayStore ?? new InMemoryReplayStore();

  return async function evaluateX402Request(
    headers: Record<string, string | string[] | undefined>
  ): Promise<X402GateDecision> {
    const rawHeader =
      headers["x-payment"] ??
      headers["X-PAYMENT"] ??
      headers["payment-signature"] ??
      headers["PAYMENT-SIGNATURE"];
    const headerValue = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;

    if (!headerValue) {
      const challenge = createX402Challenge({
        payTo: config.payTo,
        amount: config.amount,
        asset: config.asset,
        network: config.network,
        resource: config.resource,
        description: config.description,
        maxTimeoutSeconds: config.maxTimeoutSeconds,
      });
      return {
        allowed: false,
        status: 402,
        headers: challenge.headers,
        body: challenge.body,
        reason: "Missing X-PAYMENT header.",
      };
    }

    const verification = await verifyX402BscPayment({
      headerValue,
      expectedPayTo: config.payTo,
      expectedMinAmount: config.amount,
      expectedAsset: config.asset,
      expectedNetwork: config.network,
      replayStore,
      rpcUrl: config.rpcUrl,
      client: config.client,
    });

    if (!verification.valid) {
      const challenge = createX402Challenge({
        payTo: config.payTo,
        amount: config.amount,
        asset: config.asset,
        network: config.network,
        resource: config.resource,
        description: config.description,
        maxTimeoutSeconds: config.maxTimeoutSeconds,
      });
      return {
        allowed: false,
        status: 402,
        headers: challenge.headers,
        body: {
          ...challenge.body,
          error: verification.reason ?? "Invalid payment proof",
        },
        reason: verification.reason ?? "Invalid payment proof",
      };
    }

    return {
      allowed: true,
      verification,
    };
  };
}

/**
 * Drop-in Fetch API / Next.js App Router / Hono / Cloudflare Workers wrapper.
 * Automatically responds with HTTP 402 + X-PAYMENT-REQUIRED until a valid BSC FET/USDC/USDT proof is provided.
 */
export function withX402Bsc(
  config: X402GateConfig,
  handler: (request: Request, verification: X402VerificationResult) => Promise<Response> | Response
) {
  const evaluate = createX402Gate(config);

  return async function x402ProtectedHandler(request: Request): Promise<Response> {
    const headerRecord: Record<string, string | undefined> = {
      "x-payment": request.headers.get("x-payment") ?? undefined,
      "payment-signature": request.headers.get("payment-signature") ?? undefined,
    };

    const decision = await evaluate(headerRecord);
    if (!decision.allowed) {
      return new Response(JSON.stringify(decision.body), {
        status: decision.status,
        headers: decision.headers,
      });
    }

    return handler(request, decision.verification);
  };
}

