import { z } from "zod";

export const AgentLaunchCategorySchema = z.enum([
  "defi",
  "infrastructure",
  "analytics",
  "gaming",
  "social",
  "productivity",
  "other",
]);

export const TokenizeRequestSchema = z.object({
  agentAddress: z
    .string()
    .min(10, "agentAddress must be a valid Fetch.ai Agentverse address or EVM address"),
  name: z.string().min(2).max(48),
  symbol: z
    .string()
    .min(2)
    .max(12)
    .regex(/^[A-Z0-9]+$/, "symbol must be 2 to 12 uppercase alphanumeric characters"),
  description: z.string().min(12).max(1000),
  image: z.string().url("image must be a valid HTTPS URL").startsWith("https://").optional(),
  chainId: z.union([z.literal(56), z.literal(97)]).default(56),
  maxWalletAmount: z.number().positive().max(100).optional(),
  initialBuyAmount: z.number().nonnegative().max(100_000).optional(),
  category: AgentLaunchCategorySchema.default("infrastructure"),
  dryRun: z.boolean().default(true),
});

export type TokenizeRequest = z.input<typeof TokenizeRequestSchema>;
export type ValidatedTokenizeRequest = z.infer<typeof TokenizeRequestSchema>;

export interface TokenizePlanFinding {
  code: string;
  severity: "info" | "warn" | "fail";
  message: string;
}

export interface TokenizePlanResult {
  valid: boolean;
  dryRun: boolean;
  network: "bsc-mainnet" | "bsc-testnet";
  sdkPayload: Omit<ValidatedTokenizeRequest, "dryRun">;
  findings: TokenizePlanFinding[];
  handoffGuidance: string;
}

export interface AgentLaunchTokenSummary {
  address: string;
  network: "bsc-mainnet" | "bsc-testnet";
  source: "agentlaunch-api" | "bsc-rpc-fallback";
  name: string | null;
  symbol: string | null;
  priceFet: string | null;
  priceUsd: string | null;
  marketCapFet: string | null;
  graduated: boolean | null;
  progress: number | null;
  holders: number | null;
  agentId: string | null;
  onChainVerified: boolean;
  explorerUrl: string;
}
