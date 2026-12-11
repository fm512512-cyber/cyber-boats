export type BoatInfo = { id: number; name: string; color: string; perk: string };

// Ids = same as the smart contract (BIG_SAIL=0, ARMORED=1, MERCHANT=2, CANNON=3).
// Change icons / colors here to restyle the boats.
export const BOATS: BoatInfo[] = [
  { id: 0, name: "Neon Sail", color: "#35d8ff", perk: "105 m per turn" },
  { id: 1, name: "Firewall", color: "#8fb4ff", perk: "92 m per turn · pirates only take 35 m" },
  { id: 2, name: "Hash Trader", color: "#ffc447", perk: "88 m per turn · +3 GOLD per turn" },
  { id: 3, name: "Pulse Cannon", color: "#ff4fd8", perk: "83 m per turn · pushes the others back 10 m every turn" },
];

export const PLAYERS = 3;
export const SEATS = [0, 1, 2];
export const TRACK_LENGTH = 1000; // meters, must match TRACK_LENGTH in BoatRace.sol
export const COLUMNS = 25; // visual columns of the board (40 m each)
export const PICK_SECONDS = 60; // starts when YOUR turn appears on YOUR screen, then auto-pick
export const CONTRACT_PICK_TIMEOUT = 120; // must match PICK_TIMEOUT in BoatRace.sol