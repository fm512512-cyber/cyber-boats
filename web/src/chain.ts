import { Contract, FetchRequest, JsonRpcProvider } from "ethers";
import { CONTRACT_ADDRESS, RPC_URL, SEPOLIA, TOKEN_ADDRESS } from "./config";
import { BOATRACE_ABI, TOKEN_ABI } from "./abi";

// Read-only calls go through one Sepolia RPC node (never cached, always fresh).
// The session wallet also sends its transactions through this node.
// A slow node must not hang the game: every RPC call gives up after RPC_TIMEOUT_MS (ethers' default is 5 minutes).
const RPC_TIMEOUT_MS = 20_000;
const request = new FetchRequest(RPC_URL);
request.timeout = RPC_TIMEOUT_MS;
const provider = new JsonRpcProvider(request, SEPOLIA.chainId, {
  staticNetwork: true,
  cacheTimeout: -1,
});

export const readContract = new Contract(CONTRACT_ADDRESS, BOATRACE_ABI, provider);

export const readToken = new Contract(TOKEN_ADDRESS, TOKEN_ABI, provider);

export const readProvider = provider;