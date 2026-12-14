import { Contract, JsonRpcProvider } from "ethers";
import { CONTRACT_ADDRESS, RPC_URL, SEPOLIA, TOKEN_ADDRESS } from "./config";
import { BOATRACE_ABI, TOKEN_ABI } from "./abi";

// Read-only calls go through one Sepolia RPC node (never cached, always fresh).
// The session wallet also sends its transactions through this node.
const provider = new JsonRpcProvider(RPC_URL, SEPOLIA.chainId, {
  staticNetwork: true,
  cacheTimeout: -1,
});

export const readContract = new Contract(CONTRACT_ADDRESS, BOATRACE_ABI, provider);

export const readToken = new Contract(TOKEN_ADDRESS, TOKEN_ABI, provider);

export const readProvider = provider;