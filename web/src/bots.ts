import { Contract, Wallet, id as keccakId, parseEther } from "ethers";
import type { Signer } from "ethers";
import { BOATRACE_ABI, TOKEN_ABI } from "./abi";
import { readProvider, readToken } from "./chain";
import { CONTRACT_ADDRESS, TOKEN_ADDRESS } from "./config";
import { SessionWallet } from "./sessionWallet";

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
export const roomBotAddresses = (roomId: number) => roomBotKeys(roomId).map((k) => new Wallet(k).address.toLowerCase());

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
  if (!human) throw new Error("No gas for the AI player (faucet unavailable).");
  await (await human.sendTransaction({ to: bot.wallet.address, value: FALLBACK_GAS })).wait();
}

async function approveGold(bot: Bot) {
  if (await readToken.isOperator(bot.wallet.address, CONTRACT_ADDRESS)) return;
  const until = Math.floor(Date.now() / 1000) + OPERATOR_DAYS * 86400;
  await (await bot.token.setOperator(CONTRACT_ADDRESS, until)).wait();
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
      status(`AI ${i + 1} is taking its seat…`);
      register(roomId, bot.key);
      try {
        await (await bot.game.joinRoom(roomId)).wait();
      } catch (e) {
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
        await (await bot.game.joinRoom(roomId)).wait();
      }
    }
  } catch (e) {
    for (const b of bots) if (!roomBotKeys(roomId).includes(b.key)) releaseKey(b.key);
    throw e;
  }
}

// ---------------------------------------------------------------- brain
type BotState = { events: string[]; spent: number };
export const loadState = (roomId: number, addr: string) => read<BotState>(stateKey(roomId, addr), { events: [], spent: 0 });
export const saveState = (roomId: number, addr: string, s: BotState) => write(stateKey(roomId, addr), s);

/** Secure random integer in [min, max] (bot decisions don't need onchain randomness: they are just a player's choices). */
export function randInt(min: number, max: number): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return min + (a[0] % (max - min + 1));
}

const START_GOLD = 50;
const TARGET_BY_THIRD = 42; // GOLD spent in events by the 3rd event
const STORM_COST = 15;

/** Bid for a pirates / hackathon event: 7-20 GOLD, and at least 42 GOLD spent in total by the 3rd event. */
export function botBid(s: BotState, eventNumber: number): number {
  let v = randInt(7, 20);
  if (eventNumber >= 3 && s.spent + v < TARGET_BY_THIRD) v = TARGET_BY_THIRD - s.spent;
  return Math.max(0, Math.min(v, START_GOLD - s.spent)); // never more than what it can still have
}

/** Storm: pays the toll most of the time, always when it is behind its spending target at the 3rd event. */
export function botPaysStorm(s: BotState, eventNumber: number): boolean {
  if (START_GOLD - s.spent < STORM_COST) return false;
  if (eventNumber >= 3 && s.spent < TARGET_BY_THIRD) return true;
  return randInt(1, 100) <= 60;
}
