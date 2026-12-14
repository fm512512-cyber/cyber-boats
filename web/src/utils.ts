export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

export const same = (a?: string | null, b?: string | null) =>
  !!a && !!b && a.toLowerCase() === b.toLowerCase();

// Friendly text for the contract's custom errors (see abi.ts).
const REVERTS: Record<string, string> = {
  AlreadyBid: "Your bid is already in.",
  AlreadyChose: "Your choice is already in.",
  AlreadyInAnotherRoom: "You are still seated in another room (it frees itself after 10 minutes without activity).",
  AlreadyJoined: "You are already in this room.",
  GameAlreadyStarted: "The game has already started.",
  NotJoining: "This room has already started.",
  NoBiddingNow: "The bidding of this event is closed.",
  NoStormNow: "The storm decision is closed.",
  NotPicking: "The boat choice is closed.",
  NotRacing: "The next turns were already played.",
  NoSuchRoom: "This room does not exist.",
  NotAPlayer: "You are not a player of this room.",
  WaitForAllBidsOrTimeout: "Waiting for the other players (or the end of the timer).",
  WaitForAllChoicesOrTimeout: "Waiting for the other players (or the end of the timer).",
};

type TxError = { code?: string; shortMessage?: string; message?: string; revert?: { name?: string } };

export const revertName = (e: unknown) => (e as TxError)?.revert?.name ?? null;

export function errMsg(e: unknown): string {
  const x = e as TxError;
  const name = revertName(e);
  if (name && REVERTS[name]) return REVERTS[name];
  if (x.code === "ACTION_REJECTED") return "Transaction rejected.";
  if (x.code === "INSUFFICIENT_FUNDS") return "Your session wallet is out of Sepolia ETH (gas). It is being topped up, retry in a moment.";
  if (isTransient(e)) return "The network is busy, please retry.";
  return x.shortMessage ?? x.message ?? "Unknown error.";
}

/** Network hiccups worth retrying (never a real refusal of the contract). */
export function isTransient(e: unknown): boolean {
  const x = e as TxError;
  if (x?.revert) return false;
  if (["NETWORK_ERROR", "TIMEOUT", "SERVER_ERROR", "NONCE_EXPIRED", "REPLACEMENT_UNDERPRICED"].includes(x?.code ?? "")) return true;
  return /failed to fetch|429|too many requests|rate limit|timeout|timed out|ECONNRESET|socket hang up|relayer|503|502|nonce too low/i.test(
    `${x?.shortMessage ?? ""} ${x?.message ?? ""}`,
  );
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Runs an action (encrypt + send + wait) and retries it on network hiccups.
 * If a retry finds that the first attempt actually went through (`done` revert names), it counts as a success.
 */
export async function withRetry(fn: () => Promise<void>, done: string[] = [], tries = 3): Promise<void> {
  for (let i = 0; ; i++) {
    try {
      await fn();
      return;
    } catch (e) {
      const name = revertName(e);
      if (i > 0 && name && done.includes(name)) return;
      if (i >= tries - 1 || !isTransient(e)) throw e;
      await sleep(2000 * (i + 1));
    }
  }
}

// Neon identity of the 4 seats (the glyph of each seat is drawn in icons.tsx)
export const SEAT_COLORS = ["#2dffa8", "#35d8ff", "#ff4fd8", "#ffc447"];