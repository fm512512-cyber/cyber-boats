// Random events drawn by the roulette. The index MUST match the contract (0 = pirates, 1 = storm, 2 = hackathon).
export type GameEvent = { id: number; name: string; color: string };

export const EVENTS: GameEvent[] = [
  { id: 0, name: "Cyber-Pirates", color: "#ff4b6e" },
  { id: 1, name: "Ion Storm", color: "#35d8ff" },
  { id: 2, name: "Hackathon", color: "#2dffa8" },
];

export const STORM_COST = 15; // GOLD (must match STORM_COST in BoatRace.sol)
// Meters (must match BoatRace.sol)
export const STORM_DAMAGE = 90;
export const PIRATE_DAMAGE = 90;
export const PIRATE_DAMAGE_ARMORED = 35;
export const HACK_BOOST = 80;
export const HACK_PENALTY = 20;