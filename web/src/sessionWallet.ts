import { Wallet } from "ethers";
import type { Overrides, TransactionRequest, TransactionResponse } from "ethers";
import { readProvider } from "./chain";

/**
 * Session wallet: a throwaway key created in this browser, used instead of MetaMask.
 * - The key never leaves the browser (localStorage) and is never logged or sent anywhere.
 * - It only ever holds a little Sepolia test ETH (gas) and in-game GOLD: no real funds.
 * - `?player=2` (1-9) in the URL uses another key: handy to play several seats from one browser when testing.
 */
const KEY_PREFIX = "cyboats_session_key_v1";

function slot(): string {
  const p = new URLSearchParams(window.location.search).get("player");
  return p && /^[1-9]$/.test(p) ? `_${p}` : "";
}

const storageKey = () => KEY_PREFIX + slot();
const nonceKey = (address: string) => `cyboats_nonce_v1_${address.toLowerCase()}`;

function readStore(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // storage disabled: the wallet only lives as long as the page
  }
}

function writeStore(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage disabled */
  }
}

export const hasSessionKey = () => /^0x[0-9a-fA-F]{64}$/.test(readStore(storageKey()) ?? "");

// A nonce we just used is trusted over the RPC count for this long (public nodes can lag behind).
const NONCE_TRUST_MS = 30_000;

/**
 * Wallet whose transactions are sent ONE AT A TIME, across every tab of this browser (Web Locks API),
 * with a locally tracked nonce. The game sends automatic transactions (reveals, next turns) that can
 * fire while the player acts: without this they would collide on the same nonce.
 * A transaction that fails before being broadcast (revert at gas estimation) does not consume a nonce.
 */
export class SessionWallet extends Wallet {
  #queue: Promise<unknown> = Promise.resolve();

  override async sendTransaction(tx: TransactionRequest): Promise<TransactionResponse> {
    const job = () => this.#sendNow(tx);
    const locks = (navigator as Navigator & { locks?: LockManager }).locks;
    const run = locks ? () => locks.request(`cyboats_tx_${this.address}`, job) : job;
    const p = this.#queue.then(run, run);
    this.#queue = p.catch(() => {});
    return p;
  }

  async #sendNow(tx: TransactionRequest): Promise<TransactionResponse> {
    // An explicit nonce (see sendConfirmed) replaces a transaction that is stuck with that nonce.
    const nonce = tx.nonce != null ? Number(tx.nonce) : await this.#nextNonce();
    const res = await super.sendTransaction({ ...tx, nonce });
    writeStore(nonceKey(this.address), JSON.stringify({ next: nonce + 1, at: Date.now() }));
    return res;
  }

  async #nextNonce(): Promise<number> {
    const pending = await readProvider.getTransactionCount(this.address, "pending");
    try {
      const saved = JSON.parse(readStore(nonceKey(this.address)) ?? "null") as { next: number; at: number } | null;
      if (saved && saved.next > pending && Date.now() - saved.at < NONCE_TRUST_MS) return saved.next;
    } catch {
      /* ignore a corrupted entry */
    }
    return pending;
  }
}

// ---------------------------------------------------------------- confirmed sends
const CONFIRM_TIMEOUT_MS = 45_000;

/**
 * Sends a transaction and waits until it is mined. Public nodes sometimes drop a transaction or keep it pending
 * forever: after `timeoutMs` the SAME nonce is sent again with doubled fees, which replaces the stuck one.
 * `done()` checks onchain whether the wanted effect already happened (e.g. "the bot is seated"), so a transaction
 * that was mined late is never sent twice. Throws a clear error if nothing got through after `tries` attempts.
 */
export async function sendConfirmed(
  wallet: SessionWallet,
  send: (overrides: Overrides) => Promise<TransactionResponse>,
  opts: { done?: () => Promise<boolean>; tries?: number; timeoutMs?: number; onRetry?: (attempt: number) => void } = {},
): Promise<void> {
  const { done, tries = 3, timeoutMs = CONFIRM_TIMEOUT_MS, onRetry } = opts;
  const sent: string[] = []; // every hash sent so far: one of them may be mined late
  const finished = async () => {
    for (const h of sent) if ((await readProvider.getTransactionReceipt(h).catch(() => null))?.status === 1) return true;
    return !!done && (await done().catch(() => false));
  };
  for (let attempt = 0; attempt < tries; attempt++) {
    if (await finished()) return;
    let overrides: Overrides = {};
    if (attempt > 0) {
      onRetry?.(attempt);
      const fee = await readProvider.getFeeData();
      const bump = 2n ** BigInt(attempt);
      overrides = {
        nonce: await readProvider.getTransactionCount(wallet.address, "latest"),
        ...(fee.maxFeePerGas && fee.maxPriorityFeePerGas
          ? { maxFeePerGas: fee.maxFeePerGas * bump, maxPriorityFeePerGas: fee.maxPriorityFeePerGas * bump }
          : { gasPrice: (fee.gasPrice ?? 0n) * bump }),
      };
    }
    try {
      const tx = await send(overrides);
      sent.push(tx.hash);
      const receipt = await readProvider.waitForTransaction(tx.hash, 1, timeoutMs);
      if (receipt?.status === 1) return;
      if (receipt) throw new Error("The transaction was reverted.");
    } catch (e) {
      // Timeout, dropped or replaced transaction, nonce race: check and try again. A real refusal is thrown.
      const code = (e as { code?: string }).code;
      const msg = String((e as Error)?.message ?? "");
      const retryable =
        code === "TIMEOUT" ||
        code === "NONCE_EXPIRED" ||
        code === "REPLACEMENT_UNDERPRICED" ||
        code === "TRANSACTION_REPLACED" ||
        code === "NETWORK_ERROR" ||
        code === "SERVER_ERROR" ||
        /already known|nonce too low|underpriced|timeout/i.test(msg);
      if (!retryable) throw e;
      console.warn(`Transaction not confirmed (attempt ${attempt + 1}/${tries}), retrying:`, e);
    }
  }
  if (await finished()) return;
  throw new Error("The Sepolia network is slow right now: the transaction was not confirmed. Please try again.");
}

/** Loads this browser's session wallet, or creates one the first time. */
export function loadSessionWallet(): SessionWallet {
  let key = readStore(storageKey());
  if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) {
    key = Wallet.createRandom().privateKey;
    writeStore(storageKey(), key);
  }
  return new SessionWallet(key, readProvider);
}
