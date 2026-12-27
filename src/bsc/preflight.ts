import {
  createPublicClient,
  formatEther,
  formatUnits,
  getAddress,
  http,
  isAddress,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import {
  BSC_NETWORKS,
  EIP1967_IMPLEMENTATION_SLOT,
  ERC20_READ_ABI,
  type BscNetwork,
} from "./constants.js";

export type PreflightSeverity = "info" | "warn" | "fail";
export type PreflightVerdict = "PASS" | "WARN" | "FAIL";

export interface PreflightFinding {
  code: string;
  severity: PreflightSeverity;
  message: string;
}

export interface TokenPreflightInput {
  address: string;
  network?: BscNetwork;
  rpcUrl?: string;
  client?: PublicClient;
}

export interface TokenPreflightResult {
  network: BscNetwork;
  chainId: 56 | 97;
  address: Address;
  explorerUrl: string;
  hasBytecode: boolean;
  bytecodeBytes: number;
  isEip1967Proxy: boolean;
  implementationAddress: Address | null;
  erc20: {
    name: string | null;
    symbol: string | null;
    decimals: number | null;
    totalSupplyRaw: string | null;
    totalSupplyFormatted: string | null;
  };
  verdict: PreflightVerdict;
  findings: PreflightFinding[];
}

export interface WalletPreflightInput {
  address: string;
  network?: BscNetwork;
  minBnb?: string;
  minFet?: string;
  rpcUrl?: string;
  client?: PublicClient;
}

export interface WalletPreflightResult {
  network: BscNetwork;
  chainId: 56 | 97;
  address: Address;
  explorerUrl: string;
  isContractWallet: boolean;
  balances: {
    bnb: string;
    fet: string;
    usdc: string;
  };
  gasReady: boolean;
  fetReady: boolean;
  verdict: PreflightVerdict;
  findings: PreflightFinding[];
}

export function createBscClient(network: BscNetwork = "bsc-mainnet", rpcUrl?: string): PublicClient {
  const cfg = BSC_NETWORKS[network];
  return createPublicClient({
    chain: cfg.chain,
    transport: http(rpcUrl ?? cfg.defaultRpcUrl, { timeout: 15_000 }),
  });
}

function extractSlotAddress(slotValue: Hex | undefined): Address | null {
  if (!slotValue || slotValue === "0x" || /^0x0+$/.test(slotValue)) {
    return null;
  }
  const clean = slotValue.replace(/^0x/, "").padStart(64, "0");
  const addrHex = `0x${clean.slice(24)}`;
  if (/^0x0{40}$/i.test(addrHex)) {
    return null;
  }
  return getAddress(addrHex);
}

function computeVerdict(findings: PreflightFinding[]): PreflightVerdict {
  if (findings.some((f) => f.severity === "fail")) return "FAIL";
  if (findings.some((f) => f.severity === "warn")) return "WARN";
  return "PASS";
}

export async function preflightToken(input: TokenPreflightInput): Promise<TokenPreflightResult> {
  const network: BscNetwork = input.network ?? "bsc-mainnet";
  const cfg = BSC_NETWORKS[network];
  if (!isAddress(input.address)) {
    throw new Error(`Invalid EVM address: ${input.address}`);
  }
  const address = getAddress(input.address);
  const client = input.client ?? createBscClient(network, input.rpcUrl);
  const findings: PreflightFinding[] = [];

  const bytecode = await client.getBytecode({ address });
  const hasBytecode = Boolean(bytecode && bytecode !== "0x");
  const bytecodeBytes = hasBytecode && bytecode ? (bytecode.length - 2) / 2 : 0;

  if (!hasBytecode) {
    findings.push({
      code: "NO_BYTECODE",
      severity: "fail",
      message: "Address has no deployed contract bytecode on this network (EOA or undeployed).",
    });
    return {
      network,
      chainId: cfg.chainId,
      address,
      explorerUrl: `${cfg.explorerBaseUrl}/address/${address}`,
      hasBytecode: false,
      bytecodeBytes: 0,
      isEip1967Proxy: false,
      implementationAddress: null,
      erc20: {
        name: null,
        symbol: null,
        decimals: null,
        totalSupplyRaw: null,
        totalSupplyFormatted: null,
      },
      verdict: computeVerdict(findings),
      findings,
    };
  }

  let implementationAddress: Address | null = null;
  try {
    const slot = await client.getStorageAt({
      address,
      slot: EIP1967_IMPLEMENTATION_SLOT,
    });
    implementationAddress = extractSlotAddress(slot);
  } catch {
    // Some RPC nodes restrict eth_getStorageAt; continue gracefully
  }

  const isEip1967Proxy = implementationAddress !== null;
  if (isEip1967Proxy) {
    findings.push({
      code: "EIP1967_PROXY",
      severity: "warn",
      message: `Contract uses an EIP-1967 upgradeable proxy pointing to ${implementationAddress}. Verify upgrade governance before interacting.`,
    });
  }

  const safeRead = async <T>(fn: () => Promise<T>): Promise<T | null> => {
    try {
      return await fn();
    } catch {
      return null;
    }
  };

  const [name, symbol, decimals, totalSupply] = await Promise.all([
    safeRead(() => client.readContract({ address, abi: ERC20_READ_ABI, functionName: "name" })),
    safeRead(() => client.readContract({ address, abi: ERC20_READ_ABI, functionName: "symbol" })),
    safeRead(() => client.readContract({ address, abi: ERC20_READ_ABI, functionName: "decimals" })),
    safeRead(() => client.readContract({ address, abi: ERC20_READ_ABI, functionName: "totalSupply" })),
  ]);

  if (!name || !symbol || decimals === null) {
    findings.push({
      code: "INCOMPLETE_ERC20_METADATA",
      severity: "warn",
      message: "Contract did not return standard ERC-20 metadata (name, symbol, decimals).",
    });
  }

  if (totalSupply !== null && totalSupply === 0n) {
    findings.push({
      code: "ZERO_TOTAL_SUPPLY",
      severity: "warn",
      message: "ERC-20 totalSupply is 0. Token may not yet be minted or initialized.",
    });
  }

  const totalSupplyFormatted =
    totalSupply !== null && decimals !== null ? formatUnits(totalSupply, decimals) : null;

  if (findings.length === 0) {
    findings.push({
      code: "CONTRACT_VERIFIED_READ",
      severity: "info",
      message: `Verified non-proxy ERC-20 contract (${symbol ?? "unknown"}) with ${bytecodeBytes} bytes of deployed code.`,
    });
  }

  return {
    network,
    chainId: cfg.chainId,
    address,
    explorerUrl: `${cfg.explorerBaseUrl}/token/${address}`,
    hasBytecode,
    bytecodeBytes,
    isEip1967Proxy,
    implementationAddress,
    erc20: {
      name,
      symbol,
      decimals,
      totalSupplyRaw: totalSupply !== null ? totalSupply.toString() : null,
      totalSupplyFormatted,
    },
    verdict: computeVerdict(findings),
    findings,
  };
}

export async function preflightWallet(input: WalletPreflightInput): Promise<WalletPreflightResult> {
  const network: BscNetwork = input.network ?? "bsc-mainnet";
  const cfg = BSC_NETWORKS[network];
  if (!isAddress(input.address)) {
    throw new Error(`Invalid EVM wallet address: ${input.address}`);
  }
  const address = getAddress(input.address);
  const client = input.client ?? createBscClient(network, input.rpcUrl);
  const findings: PreflightFinding[] = [];

  const minBnbNum = Number(input.minBnb ?? "0.005");
  const minFetNum = Number(input.minFet ?? "1");

  const safeBalance = async (token: Address): Promise<bigint> => {
    try {
      return await client.readContract({
        address: token,
        abi: ERC20_READ_ABI,
        functionName: "balanceOf",
        args: [address],
      });
    } catch {
      return 0n;
    }
  };

  const [bnbWei, bytecode, fetRaw, usdcRaw] = await Promise.all([
    client.getBalance({ address }),
    client.getBytecode({ address }),
    safeBalance(cfg.tokens.FET),
    safeBalance(cfg.tokens.USDC),
  ]);

  const bnbFormatted = formatEther(bnbWei);
  const fetFormatted = formatUnits(fetRaw, 18);
  const usdcFormatted = formatUnits(usdcRaw, 18);
  const isContractWallet = Boolean(bytecode && bytecode !== "0x");

  const gasReady = Number(bnbFormatted) >= minBnbNum;
  const fetReady = Number(fetFormatted) >= minFetNum;

  if (!gasReady) {
    findings.push({
      code: "LOW_BNB_GAS",
      severity: "warn",
      message: `Wallet BNB balance (${bnbFormatted} BNB) is below recommended minimum (${minBnbNum} BNB) for BSC transactions.`,
    });
  }

  if (!fetReady) {
    findings.push({
      code: "LOW_FET_BALANCE",
      severity: "warn",
      message: `Wallet FET balance (${fetFormatted} FET) is below requested threshold (${minFetNum} FET).`,
    });
  }

  if (isContractWallet) {
    findings.push({
      code: "CONTRACT_WALLET",
      severity: "info",
      message: "Address is a smart contract wallet (e.g. Safe or AA wallet). Confirm EIP-1271 compatibility for off-chain signatures.",
    });
  }

  if (findings.length === 0) {
    findings.push({
      code: "WALLET_READY",
      severity: "info",
      message: `Wallet checksum ${address} has sufficient BNB gas and FET balance on ${network}.`,
    });
  }

  return {
    network,
    chainId: cfg.chainId,
    address,
    explorerUrl: `${cfg.explorerBaseUrl}/address/${address}`,
    isContractWallet,
    balances: {
      bnb: bnbFormatted,
      fet: fetFormatted,
      usdc: usdcFormatted,
    },
    gasReady,
    fetReady,
    verdict: computeVerdict(findings),
    findings,
  };
}
