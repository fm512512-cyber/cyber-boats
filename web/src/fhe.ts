/* eslint-disable @typescript-eslint/no-explicit-any */
import { initSDK, createInstance, SepoliaConfig } from "@zama-fhe/relayer-sdk/web";
import { hexlify } from "ethers";
import type { Signer } from "ethers";
import { CONTRACT_ADDRESS, RPC_URL, TOKEN_ADDRESS } from "./config";

let instancePromise: Promise<any> | null = null;

/** Charge le moteur FHE une seule fois (téléchargement WASM, ~quelques secondes). */
export function getFhe(): Promise<any> {
  if (!instancePromise) {
    instancePromise = (async () => {
      await initSDK();
      // Network = Sepolia RPC: no browser extension needed (session wallet).
      return createInstance({ ...SepoliaConfig, network: RPC_URL });
    })();
    instancePromise.catch(() => {
      instancePromise = null; // permet de réessayer
    });
  }
  return instancePromise;
}

// ---------------------------------------------------------------- one FHE job at a time
// Encrypting is heavy (WASM on the page's main thread) and asks the Zama relayer for a proof. Several
// jobs at once (you + the AI players) froze the page and could make the relayer slow down or refuse.
// Jobs now run one by one; the player's own jobs always go before the AI players' ones.
export type FhePriority = "player" | "bot";
type Job = { priority: FhePriority; run: () => Promise<void> };
const jobs: Job[] = [];
let running = false;

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));

async function pump() {
  if (running) return;
  running = true;
  try {
    while (jobs.length > 0) {
      const i = jobs.findIndex((j) => j.priority === "player");
      const job = jobs.splice(i >= 0 ? i : 0, 1)[0];
      await nextFrame(); // let the page paint between two heavy jobs
      await job.run();
    }
  } finally {
    running = false;
  }
}

function enqueue<T>(priority: FhePriority, fn: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    jobs.push({ priority, run: () => fn().then(resolve, reject) });
    pump();
  });
}

/** Loads the engine and does one dummy encryption so the first real bid doesn't freeze the page. */
export function preloadFhe(user?: string) {
  getFhe()
    .then((fhe) => {
      if (!user) return;
      return enqueue("bot", async () => {
        const input = fhe.createEncryptedInput(CONTRACT_ADDRESS, user);
        input.add64(0);
        await input.encrypt();
      });
    })
    .catch(() => {
      /* warm-up only */
    });
}

/** Chiffre une mise dans le navigateur : personne (même pas le nœud) ne voit la valeur. */
export async function encryptBid(user: string, value: number, priority: FhePriority = "player") {
  const fhe = await getFhe();
  return enqueue(priority, async () => {
    const input = fhe.createEncryptedInput(CONTRACT_ADDRESS, user);
    input.add64(value);
    const enc = await input.encrypt();
    return { handle: hexlify(enc.handles[0]), proof: hexlify(enc.inputProof) };
  });
}

/** Encrypts boat (0-3) + augmentation mask in ONE proof: a single transaction, nothing visible onchain. */
export async function encryptChoices(user: string, boat: number, augMask: number, priority: FhePriority = "player") {
  const fhe = await getFhe();
  return enqueue(priority, async () => {
    const input = fhe.createEncryptedInput(CONTRACT_ADDRESS, user);
    input.add8(boat);
    input.add8(augMask);
    const enc = await input.encrypt();
    return { boat: hexlify(enc.handles[0]), augs: hexlify(enc.handles[1]), proof: hexlify(enc.inputProof) };
  });
}

// ---------------------------------------------------------------- private decryption (GOLD balance)
type Session = { keypair: any; signature: string; start: number; days: number };
const sessions = new Map<string, Session>(); // one per wallet: you and each AI player

const validSession = (user: string) => {
  const s = sessions.get(user.toLowerCase());
  return s && Date.now() / 1000 < Number(s.start) + 23 * 3600 ? s : null;
};

export const hasDecryptSession = (user: string) => !!validSession(user);

/** Déchiffre une valeur qui m'appartient. La signature EIP-712 est faite par le wallet de session (silencieuse). */
export async function decryptMine(signer: Signer, handle: string, priority: FhePriority = "player"): Promise<number> {
  const fhe = await getFhe();
  const user = await signer.getAddress();
  return enqueue(priority, async () => {
    let s = validSession(user);
    if (!s) {
      const keypair = fhe.generateKeypair();
      const start = Math.floor(Date.now() / 1000) - 10;
      const days = 1;
      const eip712 = fhe.createEIP712(keypair.publicKey, [TOKEN_ADDRESS], start, days);
      const signature = await signer.signTypedData(
        eip712.domain,
        { UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification },
        eip712.message,
      );
      s = { keypair, signature: signature.replace("0x", ""), start, days };
      sessions.set(user.toLowerCase(), s);
    }
    const result = await fhe.userDecrypt(
      [{ handle, contractAddress: TOKEN_ADDRESS }],
      s.keypair.privateKey,
      s.keypair.publicKey,
      s.signature,
      [TOKEN_ADDRESS],
      user,
      s.start,
      s.days,
    );
    return Number(Object.values(result)[0]);
  });
}

/** Déchiffrement public (résultat vérifiable onchain) : renvoie les valeurs en clair + la preuve KMS. */
export async function publicDecrypt(handles: string[]) {
  const fhe = await getFhe();
  const res = await fhe.publicDecrypt(handles);
  return { clear: res.abiEncodedClearValues as string, proof: res.decryptionProof as string };
}
