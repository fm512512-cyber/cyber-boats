import { Wallet } from "ethers";
import type { TransactionRequest, TransactionResponse } from "ethers";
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
    const pending = await readProvider.getTransactionCount(this.address, "pending");
    let nonce = pending;
    try {
      const saved = JSON.parse(readStore(nonceKey(this.address)) ?? "null") as { next: number; at: number } | null;
      if (saved && saved.next > pending && Date.now() - saved.at < NONCE_TRUST_MS) nonce = saved.next;
    } catch {
      /* ignore a corrupted entry */
    }
    const res = await super.sendTransaction({ ...tx, nonce });
    writeStore(nonceKey(this.address), JSON.stringify({ next: nonce + 1, at: Date.now() }));
    return res;
  }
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
