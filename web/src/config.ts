// Deployed contracts (Sepolia). Update both addresses after a redeploy (printed by `npx hardhat deploy`).
// Address of the BoatRace game contract.
export const CONTRACT_ADDRESS = "0x998dD98Fb7971C54Aeca5799aB80E917e9e47d65";

// Address of the GOLD token (ERC-7984), printed by the deploy script next to the BoatRace address.
export const TOKEN_ADDRESS = "0x3C8a4e9403eA0Dc3a6E4f7dDe4900872AC3E1af1";

// Sepolia RPC used for every read and transaction of the game. A dedicated endpoint (Infura / Alchemy) is much
// more reliable than the public node: set VITE_SEPOLIA_RPC_URL in Vercel (it is visible in the page, so restrict
// that key to your domain in the provider's dashboard). Falls back to the public node.
export const RPC_URL: string =
  (import.meta.env.VITE_SEPOLIA_RPC_URL as string | undefined)?.trim() || "https://ethereum-sepolia-rpc.publicnode.com";

/** Block explorer used for "Verify on Etherscan" links. */
export const EXPLORER_URL = "https://sepolia.etherscan.io";

export const SEPOLIA = {
  chainId: 11155111,
  chainIdHex: "0xaa36a7",
  name: "Sepolia",
};