// Réglages du jeu : à modifier ici si tu redéploies le contrat.
export const CONTRACT_ADDRESS = "0xCDc415661002dc9e33779396b0a17B2255682Ef0";

// Address of the GOLD token (ERC-7984), printed by the deploy script next to the BoatRace address.
export const TOKEN_ADDRESS = "0x295DEB7B0887491c3587158Ab9329C73a754568e";

// Sepolia RPC used for every read and transaction of the game. A dedicated endpoint (Infura / Alchemy) is much
// more reliable than the public node: set VITE_SEPOLIA_RPC_URL in Vercel (it is visible in the page, so restrict
// that key to your domain in the provider's dashboard). Falls back to the public node.
export const RPC_URL: string =
  (import.meta.env.VITE_SEPOLIA_RPC_URL as string | undefined)?.trim() || "https://ethereum-sepolia-rpc.publicnode.com";

export const SEPOLIA = {
  chainId: 11155111,
  chainIdHex: "0xaa36a7",
  name: "Sepolia",
};