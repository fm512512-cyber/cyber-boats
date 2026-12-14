export type BoatInfo = { id: number; name: string; color: string; speed: number; perk: string };

// Ids and speeds = same as the smart contract (BIG_SAIL=0, ARMORED=1, MERCHANT=2, CANNON=3; SPEED_* in BoatRace.sol).
// Change icons / colors here to restyle the boats.
const boat = (id: number, name: string, color: string, speed: number, extra?: string): BoatInfo => ({
  id,
  name,
  color,
  speed,
  perk: `${speed} m per turn${extra ? ` · ${extra}` : ""}`,
});

export const BOATS: BoatInfo[] = [
  boat(0, "Neon Sail", "#35d8ff", 99),
  boat(1, "Firewall", "#8fb4ff", 94, "pirates only take 35 m"),
  boat(2, "Hash Trader", "#ffc447", 88, "+3 GOLD per turn"),
  boat(3, "Pulse Cannon", "#ff4fd8", 85, "pushes the others back 10 m every turn"),
];

export const PLAYERS = 3; // must match PLAYERS in BoatRace.sol
export const SEATS = [0, 1, 2];
export const TRACK_LENGTH = 1000; // meters, must match TRACK_LENGTH in BoatRace.sol
export const COLUMNS = 25; // visual columns of the board (40 m each)
