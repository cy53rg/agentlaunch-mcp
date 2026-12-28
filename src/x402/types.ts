import type { Address, Hex } from "viem";
import type { BscNetwork } from "../bsc/constants.js";

export type X402Asset = "FET" | "USDC" | "USDT";

export interface X402PaymentRequirements {
  x402Version: 1;
  scheme: "exact";
  network: BscNetwork;
  chainId: 56 | 97;
  asset: X402Asset;
  assetAddress: Address;
  decimals: number;
  payTo: Address;
  maxAmountRequired: string;
  amountFormatted: string;
  resource: string;
  description: string;
  mimeType: string;
  maxTimeoutSeconds: number;
  nonce: string;
  expiresAt: string;
}

export interface X402ChallengeResponse {
  x402Version: 1;
  error: string;
  accepts: X402PaymentRequirements[];
}

export interface X402PaymentProof {
  txHash: Hex;
  network: BscNetwork;
  asset?: X402Asset;
  payer?: Address;
  nonce?: string;
}

export interface X402VerificationResult {
  valid: boolean;
  reason?: string;
  txHash?: Hex;
  payer?: Address;
  recipient?: Address;
  asset?: X402Asset;
  amountRaw?: string;
  amountFormatted?: string;
  blockNumber?: string;
  confirmations?: number;
  txAgeSeconds?: number;
}

export interface X402ProbeFinding {
  code: string;
  severity: "info" | "warn" | "fail";
  message: string;
}

export interface X402ProbeResult {
  url: string;
  reachable: boolean;
  httpStatus: number | null;
  isX402Challenge: boolean;
  acceptsCount: number;
  accepts: unknown[];
  safeToPay: boolean;
  findings: X402ProbeFinding[];
}
