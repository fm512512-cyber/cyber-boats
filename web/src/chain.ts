import { Contract, JsonRpcProvider } from "ethers";
import { CONTRACT_ADDRESS, RPC_URL, SEPOLIA, TOKEN_ADDRESS } from "./config";
import { BOATRACE_ABI, TOKEN_ABI } from "./abi";

// Lectures (sans signature) via un nœud Sepolia public : toujours frais.
// Le wallet de session envoie aussi ses transactions par ce nœud.
const provider = new JsonRpcProvider(RPC_URL, SEPOLIA.chainId, {
  staticNetwork: true,
  cacheTimeout: -1,
});

export const readContract = new Contract(CONTRACT_ADDRESS, BOATRACE_ABI, provider);

export const readToken = new Contract(TOKEN_ADDRESS, TOKEN_ABI, provider);

export const readProvider = provider;