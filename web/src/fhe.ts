// Client side of the FHE engine. Every heavy operation runs in a Web Worker (./fhe.worker.ts); the page only sends
// requests and awaits the answers, so encrypting a bid never freezes the board.
import type { Signer } from "ethers";
import { CONTRACT_ADDRESS, TOKEN_ADDRESS } from "./config";
import type { ClearInput, DecryptSession, EncryptResult, FheRequest, FheResponse, PublicDecryptResult } from "./fhe.protocol";

// ---------------------------------------------------------------- worker RPC
let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL("./fhe.worker.ts", import.meta.url), { type: "module", name: "fhe" });
    worker.onmessage = (e: MessageEvent<FheResponse>) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if (e.data.ok) p.resolve(e.data.result);
      else p.reject(new Error(e.data.error));
    };
    worker.onerror = (e) => {
      // The worker itself crashed: fail every request and start a fresh one next time.
      for (const p of pending.values()) p.reject(new Error(e.message || "FHE worker crashed"));
      pending.clear();
      worker?.terminate();
      worker = null;
    };
  }
  return worker;
}

function call<T>(req: FheRequest): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
    getWorker().postMessage({ id, req });
  });
}

// ---------------------------------------------------------------- one proof at a time, the player first
// Each encryption asks the Zama relayer for a proof. Running the player's and the AI players' jobs one by one keeps
// the relayer happy, and the player's own jobs always jump ahead of the AI ones.
export type FhePriority = "player" | "bot";
type Job = { priority: FhePriority; run: () => Promise<void> };
const jobs: Job[] = [];
let running = false;

async function pump() {
  if (running) return;
  running = true;
  try {
    while (jobs.length > 0) {
      const i = jobs.findIndex((j) => j.priority === "player");
      await jobs.splice(i >= 0 ? i : 0, 1)[0].run();
    }
  } finally {
    running = false;
  }
}

function enqueue<T>(priority: FhePriority, fn: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    jobs.push({ priority, run: () => fn().then(resolve, reject) });
    void pump();
  });
}

const encrypt = (user: string, inputs: ClearInput[], priority: FhePriority) =>
  enqueue(priority, () => call<EncryptResult>({ op: "encrypt", contract: CONTRACT_ADDRESS, user, inputs }));

// ---------------------------------------------------------------- public API

/** Starts the worker and loads the FHE engine in the background, so the first bid is fast. */
export function preloadFhe() {
  call({ op: "init" }).catch(() => {
    /* warm-up only: the real call will retry */
  });
}

/** Encrypts a bid in the browser: nobody, not even the node, sees the value. */
export async function encryptBid(user: string, value: number, priority: FhePriority = "player") {
  const { handles, proof } = await encrypt(user, [{ type: "u64", value }], priority);
  return { handle: handles[0], proof };
}

/** Encrypts boat (0-3) + augmentation mask in ONE proof: a single transaction, nothing visible onchain. */
export async function encryptChoices(user: string, boat: number, augMask: number, priority: FhePriority = "player") {
  const { handles, proof } = await encrypt(
    user,
    [
      { type: "u8", value: boat },
      { type: "u8", value: augMask },
    ],
    priority,
  );
  return { boat: handles[0], augs: handles[1], proof };
}

// Private decryption (GOLD balance). The keypair lives in the worker; the page keeps the wallet's EIP-712 signature.
const sessions = new Map<string, { signature: string; start: number }>();
const SESSION_TTL_S = 23 * 3600;

const validSession = (user: string) => {
  const s = sessions.get(user.toLowerCase());
  return s && Date.now() / 1000 < s.start + SESSION_TTL_S ? s : null;
};

export const hasDecryptSession = (user: string) => !!validSession(user);

/** Decrypts a GOLD value owned by `signer`. The session wallet signs the EIP-712 request silently. */
export async function decryptMine(signer: Signer, handle: string, priority: FhePriority = "player"): Promise<number> {
  const user = await signer.getAddress();
  return enqueue(priority, async () => {
    let s = validSession(user);
    if (!s) {
      const { eip712, start } = await call<DecryptSession>({ op: "decryptSession", user, contract: TOKEN_ADDRESS });
      const signature = await signer.signTypedData(
        eip712.domain,
        { UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification },
        eip712.message,
      );
      s = { signature, start };
      sessions.set(user.toLowerCase(), s);
    }
    return call<number>({ op: "userDecrypt", user, contract: TOKEN_ADDRESS, handle, signature: s.signature });
  });
}

/** Public decryption (verifiable onchain): returns the ABI-encoded clear values and the KMS proof. */
export function publicDecrypt(handles: string[]) {
  return call<PublicDecryptResult>({ op: "publicDecrypt", handles });
}
