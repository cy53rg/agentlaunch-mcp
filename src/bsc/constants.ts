import { parseAbi, type Address } from "viem";
import { bsc, bscTestnet } from "viem/chains";

export type BscNetwork = "bsc-mainnet" | "bsc-testnet";

export interface BscNetworkConfig {
  id: BscNetwork;
  chainId: 56 | 97;
  chain: typeof bsc | typeof bscTestnet;
  defaultRpcUrl: string;
  explorerBaseUrl: string;
  tokens: {
    FET: Address;
    USDC: Address;
    USDT: Address;
  };
}

export const BSC_NETWORKS: Record<BscNetwork, BscNetworkConfig> = {
  "bsc-mainnet": {
    id: "bsc-mainnet",
    chainId: 56,
    chain: bsc,
    defaultRpcUrl: "https://bsc-dataseed.binance.org",
    explorerBaseUrl: "https://bscscan.com",
    tokens: {
      // Official Fetch.ai FET token on BNB Chain (BSC)
      FET: "0x031b41e504677879370e9dbcf937283a8691fa7f",
      USDC: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d",
      USDT: "0x55d398326f99059fF775485246999027B3197955",
    },
  },
  "bsc-testnet": {
    id: "bsc-testnet",
    chainId: 97,
    chain: bscTestnet,
    defaultRpcUrl: "https://data-seed-prebsc-1-s1.binance.org:8545",
    explorerBaseUrl: "https://testnet.bscscan.com",
    tokens: {
      FET: "0x031b41e504677879370e9dbcf937283a8691fa7f",
      USDC: "0x64544969ed7EBf5f083679233325356EbE738930",
      USDT: "0x337610d27c682E347C9cD60BD4b3b107C9d34dDd",
    },
  },
};

// EIP-1967 standard storage slots for upgradeable proxy detection
export const EIP1967_IMPLEMENTATION_SLOT =
  "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc" as const;

export const EIP1967_ADMIN_SLOT =
  "0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103" as const;

export const ERC20_READ_ABI = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function totalSupply() view returns (uint256)",
  "function balanceOf(address account) view returns (uint256)",
  "event Transfer(address indexed from, address indexed to, uint256 value)",
]);
