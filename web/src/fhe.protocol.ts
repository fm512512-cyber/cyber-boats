// Messages exchanged between the page (fhe.ts) and the FHE worker (fhe.worker.ts).

/** A clear value to encrypt, with its FHE type. */
export type ClearInput = { type: "u8" | "u64"; value: number };

export type FheRequest =
  | { op: "init" }
  | { op: "encrypt"; contract: string; user: string; inputs: ClearInput[] }
  /** Creates a decryption keypair for `user` (kept in the worker) and returns the EIP-712 data to sign. */
  | { op: "decryptSession"; user: string; contract: string }
  | { op: "userDecrypt"; user: string; contract: string; handle: string; signature: string }
  | { op: "publicDecrypt"; handles: string[] };

export type EncryptResult = { handles: string[]; proof: string };

export type DecryptSession = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  eip712: { domain: any; types: any; message: any };
  start: number;
  days: number;
};

export type PublicDecryptResult = { clear: string; proof: string };

export type FheResponse = { id: number; ok: true; result: unknown } | { id: number; ok: false; error: string };
