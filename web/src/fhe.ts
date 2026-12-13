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
      // Network = public Sepolia RPC: no browser extension needed (session wallet).
      return createInstance({ ...SepoliaConfig, network: RPC_URL });
    })();
    instancePromise.catch(() => {
      instancePromise = null; // permet de réessayer
    });
  }
  return instancePromise;
}

/** Loads the engine and does one dummy encryption so the first real bid doesn't freeze the page. */
export function preloadFhe(user?: string) {
  getFhe()
    .then(async (fhe) => {
      if (!user) return;
      try {
        const input = fhe.createEncryptedInput(CONTRACT_ADDRESS, user);
        input.add64(0);
        await input.encrypt();
      } catch {
        /* warm-up only */
      }
    })
    .catch(() => {});
}

/** Chiffre une mise dans le navigateur : personne (même pas le nœud) ne voit la valeur. */
export async function encryptBid(user: string, value: number) {
  const fhe = await getFhe();
  const input = fhe.createEncryptedInput(CONTRACT_ADDRESS, user);
  input.add64(value);
  const enc = await input.encrypt();
  return { handle: hexlify(enc.handles[0]), proof: hexlify(enc.inputProof) };
}

/** Encrypts boat (0-3) + augmentation mask in ONE proof: a single transaction, nothing visible onchain. */
export async function encryptChoices(user: string, boat: number, augMask: number) {
  const fhe = await getFhe();
  const input = fhe.createEncryptedInput(CONTRACT_ADDRESS, user);
  input.add8(boat);
  input.add8(augMask);
  const enc = await input.encrypt();
  return { boat: hexlify(enc.handles[0]), augs: hexlify(enc.handles[1]), proof: hexlify(enc.inputProof) };
}

type Session = { keypair: any; signature: string; start: number; days: number; user: string };
let session: Session | null = null;

export const hasDecryptSession = (user: string) =>
  !!session && session.user.toLowerCase() === user.toLowerCase() && Date.now() / 1000 < Number(session.start) + 23 * 3600;

/** Déchiffre une valeur qui m'appartient. La signature EIP-712 est faite par le wallet de session (silencieuse). */
export async function decryptMine(signer: Signer, handle: string): Promise<number> {
  const fhe = await getFhe();
  const user = await signer.getAddress();
  if (!hasDecryptSession(user)) {
    const keypair = fhe.generateKeypair();
    const start = Math.floor(Date.now() / 1000) - 10;
    const days = 1;
    const eip712 = fhe.createEIP712(keypair.publicKey, [TOKEN_ADDRESS], start, days);
    const signature = await signer.signTypedData(
      eip712.domain,
      { UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification },
      eip712.message,
    );
    session = { keypair, signature: signature.replace("0x", ""), start, days, user };
  }
  const s = session!;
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
}

/** Déchiffrement public (résultat vérifiable onchain) : renvoie les valeurs en clair + la preuve KMS. */
export async function publicDecrypt(handles: string[]) {
  const fhe = await getFhe();
  const res = await fhe.publicDecrypt(handles);
  return { clear: res.abiEncodedClearValues as string, proof: res.decryptionProof as string };
}