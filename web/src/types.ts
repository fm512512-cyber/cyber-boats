export const PHASE_LABELS = [
  "Waiting for players",
  "Choosing boats",
  "Revealing boats",
  "Race",
  "Cyber-pirate bids",
  "Revealing cyber-pirates",
  "Finished",
  "Event roulette",
  "Ion storm: your choice",
  "Ion storm: revealing",
  "Hackathon: bids",
  "Hackathon: revealing",
];

export type RoomData = {
  id: number;
  phase: number;
  playerCount: number;
  roundCount: number;
  bidMask: number;
  pickMask: number;
  arrivedCount: number;
  turn: number;
  deadline: number; // timestamp in seconds, 0 = no deadline
  startAt: number; // end of the start countdown (timestamp in seconds)
  updatedAt: number; // last activity in the room (timestamp in seconds)
  players: string[];
  boatOf: number[];
  position: number[];
  arrived: boolean[];
  finishOrder: number[];
};

const bits = (m: number) => ((m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1)) as number;

/**
 * True if `next` is not older than `prev`. Every phase change, join or leave updates `updatedAt`; inside one phase
 * the counters and masks only grow. A node lagging behind would otherwise make boats and phases jump back and forth.
 */
export function notOlder(prev: RoomData, next: RoomData): boolean {
  if (prev.id !== next.id) return true;
  if (next.updatedAt !== prev.updatedAt) return next.updatedAt > prev.updatedAt;
  return (
    next.turn >= prev.turn &&
    next.playerCount >= prev.playerCount &&
    next.roundCount >= prev.roundCount &&
    bits(next.bidMask) >= bits(prev.bidMask) &&
    bits(next.pickMask) >= bits(prev.pickMask)
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function parseRoom(id: number, r: any): RoomData {
  return {
    id,
    phase: Number(r.phase),
    playerCount: Number(r.playerCount),
    roundCount: Number(r.roundCount),
    bidMask: Number(r.bidMask),
    pickMask: Number(r.pickMask),
    arrivedCount: Number(r.arrivedCount),
    turn: Number(r.turn),
    deadline: Number(r.deadline),
    startAt: Number(r.startAt),
    updatedAt: Number(r.updatedAt),
    players: [...r.players].map(String),
    boatOf: [...r.boatOf].map(Number),
    position: [...r.position].map(Number),
    arrived: [...r.arrived].map(Boolean),
    finishOrder: [...r.finishOrder].map(Number),
  };
}