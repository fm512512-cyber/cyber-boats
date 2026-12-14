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