import { Contract, Wallet, id as keccakId, parseEther } from "ethers";
import type { Signer } from "ethers";
import { BOATRACE_ABI, TOKEN_ABI } from "./abi";
import { readContract, readProvider, readToken } from "./chain";
import { CONTRACT_ADDRESS, TOKEN_ADDRESS } from "./config";
import { SessionWallet, sendConfirmed } from "./sessionWallet";

/**
 * AI players ("bots"). No contract change: a bot is just another throwaway session wallet, created and
 * driven by the browser of the player who added it. It joins the room, gets its 50 GOLD like everybody,
 * and plays with encrypted inputs exactly like a human (its choices and bids stay confidential).
 * If that browser is closed, the game goes on: the contract's timeouts play for the absent bots.
 */

const POOL_KEY = "cyboats_botpool_v1"; // reusable bot keys of this browser (keeps their leftover gas)
const roomKey = (roomId: number) => `cyboats_bots_v1_${CONTRACT_ADDRESS}_${roomId}`;
const stateKey = (roomId: number, addr: string) => `cyboats_botstate_v1_${CONTRACT_ADDRESS}_${roomId}_${addr.toLowerCase()}`;
const BUSY_MS = 3 * 60 * 60 * 1000; // a pool key is reserved for a room this long (or until the race ends)
const LOW_GAS = parseEther("0.004");
const FALLBACK_GAS = parseEther("0.01"); // sent by the human wallet if the faucet is unavailable
const HUMAN_KEEPS = parseEther("0.012"); // ...only if the human keeps at least this much for its own moves
const OPERATOR_DAYS = 60;
const ALREADY_IN_ROOM = keccakId("AlreadyInAnotherRoom()").slice(0, 10);

type PoolEntry = { key: string; busyUntil: number };

function read<T>(k: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(k) ?? "null") as T) ?? fallback;
  } catch {
    return fallback;
  }
}
function write(k: string, v: unknown) {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* storage disabled */
  }
}

// ---------------------------------------------------------------- keys
function takeKey(): string {
  const pool = read<PoolEntry[]>(POOL_KEY, []);
  const now = Date.now();
  let entry = pool.find((e) => e.busyUntil < now);
  if (!entry) {
    entry = { key: Wallet.createRandom().privateKey, busyUntil: 0 };
    pool.push(entry);
  }
  entry.busyUntil = now + BUSY_MS;
  write(POOL_KEY, pool.slice(-8));
  return entry.key;
}

function releaseKey(key: string, burn = false) {
  const pool = read<PoolEntry[]>(POOL_KEY, []);
  write(
    POOL_KEY,
    burn ? pool.filter((e) => e.key !== key) : pool.map((e) => (e.key === key ? { ...e, busyUntil: 0 } : e)),
  );
}

/** Keys of the bots this browser drives in a room. */
export const roomBotKeys = (roomId: number) => read<string[]>(roomKey(roomId), []);

/** Addresses of the bots this browser drives in a room (to label them "AI"). */
const addrCache = new Map<string, string>(); // key -> address (deriving an address from a key is not free)
const addressOf = (key: string) => {
  let a = addrCache.get(key);
  if (!a) {
    a = new Wallet(key).address.toLowerCase();
    addrCache.set(key, a);
  }
  return a;
};
export const roomBotAddresses = (roomId: number) => roomBotKeys(roomId).map(addressOf);

function register(roomId: number, key: string) {
  write(roomKey(roomId), [...new Set([...roomBotKeys(roomId), key])]);
}
function unregister(roomId: number, key: string) {
  write(roomKey(roomId), roomBotKeys(roomId).filter((k) => k !== key));
}

/** The race is over: free the bot keys of this room for the next games. */
export function releaseRoomBots(roomId: number) {
  for (const k of roomBotKeys(roomId)) {
    releaseKey(k);
    try {
      localStorage.removeItem(stateKey(roomId, new Wallet(k).address));
    } catch {
      /* ignore */
    }
  }
  try {
    localStorage.removeItem(roomKey(roomId));
  } catch {
    /* ignore */
  }
}

export type Bot = { key: string; wallet: SessionWallet; game: Contract; token: Contract };

export function makeBot(key: string): Bot {
  const wallet = new SessionWallet(key, readProvider);
  return {
    key,
    wallet,
    game: new Contract(CONTRACT_ADDRESS, BOATRACE_ABI, wallet),
    token: new Contract(TOKEN_ADDRESS, TOKEN_ABI, wallet),
  };
}

// ---------------------------------------------------------------- joining
async function fundBot(bot: Bot, human: Signer | null) {
  if ((await readProvider.getBalance(bot.wallet.address)) >= LOW_GAS) return;
  try {
    const res = await fetch("/api/fund", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ address: bot.wallet.address }),
    });
    const body = (await res.json().catch(() => ({}))) as { txHash?: string; error?: string };
    if (!res.ok) throw new Error(body.error ?? `faucet ${res.status}`);
    if (body.txHash) await readProvider.waitForTransaction(body.txHash, 1, 120_000);
    if ((await readProvider.getBalance(bot.wallet.address)) >= LOW_GAS) return;
  } catch (e) {
    console.warn("Faucet unavailable for the bot, using your session wallet instead:", e);
  }
  // Fallback: lend gas from your own session wallet, but only if it keeps enough to play itself.
  const mine = human ? await readProvider.getBalance(await human.getAddress()) : 0n;
  if (!human || mine < HUMAN_KEEPS + FALLBACK_GAS) throw new Error("No gas available for the AI player (faucet unavailable). Retry in a minute.");
  const funded = async () => (await readProvider.getBalance(bot.wallet.address)) >= LOW_GAS;
  if (human instanceof SessionWallet) {
    await sendConfirmed(human, (o) => human.sendTransaction({ ...o, to: bot.wallet.address, value: FALLBACK_GAS }), {
      done: funded,
    });
  } else {
    await (await human.sendTransaction({ to: bot.wallet.address, value: FALLBACK_GAS })).wait();
  }
}

async function approveGold(bot: Bot) {
  const until = Math.floor(Date.now() / 1000) + OPERATOR_DAYS * 86400;
  await sendConfirmed(bot.wallet, (o) => bot.token.setOperator(CONTRACT_ADDRESS, until, o), {
    done: () => readToken.isOperator(bot.wallet.address, CONTRACT_ADDRESS),
  });
}

const isSeated = async (roomId: number, addr: string) => {
  const room = await readContract.getRoom(roomId);
  return (room.players as string[]).some((p) => p.toLowerCase() === addr.toLowerCase());
};

/** Sends joinRoom and makes sure it is mined (re-sent with higher fees if a node drops it). */
async function joinSeat(bot: Bot, roomId: number, label: string, status: (s: string) => void) {
  await sendConfirmed(bot.wallet, (o) => bot.game.joinRoom(roomId, o), {
    done: () => isSeated(roomId, bot.wallet.address),
    onRetry: (n) => status(`${label} is taking its seat… (network slow, retry ${n})`),
  });
}

/** Gets `count` bots ready (gas + GOLD approval) in parallel, then seats them one by one (the last one starts the game). */
export async function addBotsAndStart(roomId: number, count: number, human: Signer | null, status: (s: string) => void) {
  const bots = Array.from({ length: count }, () => makeBot(takeKey()));
  try {
    status(`Preparing ${count === 1 ? "the AI player" : `${count} AI players`} (gas + GOLD approval)…`);
    await Promise.all(bots.map(async (b) => {
      await fundBot(b, human);
      await approveGold(b);
    }));
    for (let i = 0; i < bots.length; i++) {
      let bot = bots[i];
      const label = `AI ${i + 1}`;
      status(`${label} is taking its seat…`);
      register(roomId, bot.key);
      try {
        await joinSeat(bot, roomId, label, status);
      } catch (e) {
        if (await isSeated(roomId, bot.wallet.address).catch(() => false)) continue; // got through after all
        unregister(roomId, bot.key);
        const data = String((e as { data?: string }).data ?? (e as { info?: { error?: { data?: string } } }).info?.error?.data ?? "");
        if (!data.startsWith(ALREADY_IN_ROOM)) throw e;
        // that key is still stuck in an old unfinished room: use a brand new bot
        releaseKey(bot.key, true);
        bot = makeBot(takeKey());
        bots[i] = bot;
        await fundBot(bot, human);
        await approveGold(bot);
        register(roomId, bot.key);
        await joinSeat(bot, roomId, label, status);
      }
    }
  } catch (e) {
    for (const b of bots) if (!roomBotKeys(roomId).includes(b.key)) releaseKey(b.key);
    throw e;
  }
}

// ---------------------------------------------------------------- brain
// spent / toll: GOLD this bot put in bids / storm tolls (fallback when its balance cannot be decrypted)
// mood: its personality for this race (0.75 = cautious, 1.3 = bold), drawn once
type BotState = { events: string[]; spent: number; toll: number; mood?: number };
export const loadState = (roomId: number, addr: string) =>
  read<BotState>(stateKey(roomId, addr), { events: [], spent: 0, toll: 0 });
export const saveState = (roomId: number, addr: string, s: BotState) => write(stateKey(roomId, addr), s);

/** Secure random integer in [min, max] (bot decisions don't need onchain randomness: they are just a player's choices). */
export function randInt(min: number, max: number): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return min + (a[0] % (max - min + 1));
}
const rand = (min: number, max: number) => min + (randInt(0, 1_000_000) / 1_000_000) * (max - min);

export const botMood = (s: BotState) => s.mood ?? rand(0.75, 1.3);

const START_GOLD = 50;
const STORM_COST = 15;
const TRACK = 1000;
const FIREWALL = 1;

/** What a bot knows when it decides: all public, except its own GOLD balance (decrypted for itself only). */
export type Situation = {
  seat: number;
  gold: number;
  positions: number[];
  arrived: boolean[];
  boat: number;
  mood: number;
};

function standing(x: Situation) {
  const me = x.positions[x.seat];
  const others = x.positions.filter((_, i) => i !== x.seat);
  const leader = Math.max(...x.positions);
  const racing = x.positions.filter((_, i) => !x.arrived[i]);
  return {
    isLast: !x.arrived[x.seat] && me <= Math.min(...racing),
    isLeader: me >= leader,
    lead: me - Math.max(...others), // > 0: ahead of everybody by that much
    behind: leader - me,
    progress: Math.min(1, leader / TRACK), // GOLD is worth nothing once the race is over: spend more near the end
  };
}

/**
 * Bid for an event, as a share of the GOLD the bot still has, shaped by its place in the race:
 * - Cyber-Pirates (lowest bid goes back): the last boat protects itself, a comfortable leader saves GOLD,
 *   the Firewall (pirates hurt it less) and boats already arrived bid little.
 * - Hackathon (highest +80 m, middle takes the highest bid, lowest -20 m): a boat far behind goes for the top,
 *   the leader aims for the middle.
 */
export function botBid(kind: "pirates" | "hackathon", x: Situation): number {
  if (x.gold <= 0) return 0;
  const st = standing(x);
  let f: number;
  if (x.arrived[x.seat]) f = rand(0.02, 0.1);
  else if (kind === "pirates") {
    f = st.isLast ? 0.38 : st.isLeader ? (st.lead > 150 ? 0.12 : 0.22) : 0.28;
    if (x.boat === FIREWALL) f *= 0.6;
  } else {
    f = st.behind > 120 ? 0.45 : st.isLeader ? rand(0.12, 0.28) : 0.3;
  }
  f += st.progress > 0.7 ? 0.15 : 0;
  f *= x.mood * rand(0.7, 1.3);
  return Math.max(1, Math.min(50, x.gold, Math.round(x.gold * f)));
}

/** Storm: pay the toll to stay, or go back. Never pays when it has arrived (the storm cannot touch it). */
export function botPaysStorm(x: Situation): boolean {
  if (x.arrived[x.seat] || x.gold < STORM_COST) return false;
  const st = standing(x);
  let p = 0.55;
  if (!st.isLeader || st.lead < 100) p += 0.2; // close race: every meter counts
  if (x.gold - STORM_COST < 15 && st.progress < 0.6) p -= 0.35; // keep GOLD for the pirates
  if (st.progress > 0.75) p += 0.15;
  p *= Math.min(1.15, x.mood);
  return rand(0, 1) < p;
}

/** Fallback when the balance cannot be decrypted: what it started with minus what it spent. */
export const estimateGold = (s: BotState) => Math.max(0, START_GOLD - s.spent - s.toll);
