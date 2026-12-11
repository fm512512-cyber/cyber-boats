// Secret augmentations bought with the boat. Ids/bits and costs MUST match BoatRace.sol.
export type Augment = { id: number; bit: number; name: string; cost: number; text: string };

export const AUGMENTS: Augment[] = [
  { id: 0, bit: 1, name: "Lucky Hash", cost: 6, text: "Each pirate bid between the two others' bids earns you 5 GOLD." },
  { id: 1, bit: 2, name: "Data Thief", cost: 14, text: "Each pirate bid: you steal 20% of what the two others bid together." },
  { id: 2, bit: 4, name: "Failsafe", cost: 5, text: "If you are last in the race, your pirate bid counts +20%." },
];

export const augmentsCost = (mask: number) => AUGMENTS.reduce((t, a) => ((mask & a.bit) !== 0 ? t + a.cost : t), 0);

// What I bought is kept in this browser only (the contract keeps it encrypted, nobody else can know).
export const augKey = (contract: string, roomId: number, me: string) => `pb_augs_${contract}_${roomId}_${me.toLowerCase()}`;