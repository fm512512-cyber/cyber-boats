/// <reference lib="webworker" />
// Runs the whole Zama relayer SDK (TFHE + KMS WebAssembly) off the page's main thread.
//
// Encrypting a value builds a zero-knowledge proof that takes seconds of pure CPU work. Done on the main thread it
// froze the whole page (board animations, timers, clicks). Here it only keeps this worker busy. When the page is
// cross-origin isolated (COOP/COEP headers, see vercel.json) the SDK also gets a thread pool and runs much faster.
import { initSDK, createInstance, SepoliaConfig } from "@zama-fhe/relayer-sdk/web";
import { hexlify } from "ethers";
import { RPC_URL } from "./config";
import type { DecryptSession, EncryptResult, FheRequest, FheResponse, PublicDecryptResult } from "./fhe.protocol";

declare const self: DedicatedWorkerGlobalScope;

const DECRYPT_SESSION_DAYS = 1;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let instance: Promise<any> | null = null;

/** Loads the WebAssembly modules and the network public key, once. */
function getInstance() {
  if (!instance) {
    instance = (async () => {
      const threads = self.crossOriginIsolated ? Math.min(navigator.hardwareConcurrency || 2, 8) : 0;
      try {
        await initSDK({ thread: threads });
      } catch (e) {
        if (!threads) throw e;
        console.warn("FHE thread pool unavailable, using a single thread:", e);
        await initSDK({ thread: 0 });
      }
      return createInstance({ ...SepoliaConfig, network: RPC_URL });
    })();
    instance.catch(() => (instance = null)); // allow a retry after a network error
  }
  return instance;
}

// One private-decryption keypair per wallet (the player and each AI player). The private key never leaves the worker.
const keypairs = new Map<string, { publicKey: string; privateKey: string; start: number; days: number }>();

async function handle(req: FheRequest): Promise<unknown> {
  const fhe = await getInstance();
  switch (req.op) {
    case "init":
      return true;

    case "encrypt": {
      const input = fhe.createEncryptedInput(req.contract, req.user);
      for (const { type, value } of req.inputs) {
        if (type === "u8") input.add8(value);
        else input.add64(value);
      }
      const enc = await input.encrypt();
      return { handles: enc.handles.map((h: Uint8Array) => hexlify(h)), proof: hexlify(enc.inputProof) } satisfies EncryptResult;
    }

    case "decryptSession": {
      const { publicKey, privateKey } = fhe.generateKeypair();
      const start = Math.floor(Date.now() / 1000) - 10;
      keypairs.set(req.user.toLowerCase(), { publicKey, privateKey, start, days: DECRYPT_SESSION_DAYS });
      const eip712 = fhe.createEIP712(publicKey, [req.contract], start, DECRYPT_SESSION_DAYS);
      return { eip712, start, days: DECRYPT_SESSION_DAYS } satisfies DecryptSession;
    }

    case "userDecrypt": {
      const kp = keypairs.get(req.user.toLowerCase());
      if (!kp) throw new Error("No decryption session for this wallet");
      const result = await fhe.userDecrypt(
        [{ handle: req.handle, contractAddress: req.contract }],
        kp.privateKey,
        kp.publicKey,
        req.signature.replace(/^0x/, ""),
        [req.contract],
        req.user,
        kp.start,
        kp.days,
      );
      return Number(Object.values(result)[0]);
    }

    case "publicDecrypt": {
      const res = await fhe.publicDecrypt(req.handles);
      return { clear: res.abiEncodedClearValues, proof: res.decryptionProof } satisfies PublicDecryptResult;
    }
  }
}

self.onmessage = async (e: MessageEvent<{ id: number; req: FheRequest }>) => {
  const { id, req } = e.data;
  let msg: FheResponse;
  try {
    msg = { id, ok: true, result: await handle(req) };
  } catch (err) {
    msg = { id, ok: false, error: err instanceof Error ? err.message : String(err) };
  }
  self.postMessage(msg);
};
