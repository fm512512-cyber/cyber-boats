/**
 * Vercel serverless function: POST /api/fund { address }
 * Tops up a player's session wallet with Sepolia ETH so they never need their own ETH.
 *
 * Server-side environment variables (Vercel > Project > Settings > Environment Variables):
 *   FUNDER_PRIVATE_KEY   required  key of a DEDICATED funder wallet (never prefix it with VITE_, never commit it)
 *   SEPOLIA_RPC_URL      optional  defaults to a public Sepolia node
 *   FUND_TARGET_ETH      optional  balance a wallet is topped up to (default 0.015)
 *   FUND_MIN_ETH         optional  only wallets below this balance are funded (default 0.005)
 *   FUND_DAILY_MAX       optional  max top-ups per day, all players together (default 300, needs Redis)
 *   FUND_IP_MAX          optional  max top-ups per IP per hour (default 10)
 *   ALLOWED_ORIGIN       optional  e.g. https://cy-boats.vercel.app: refuses calls from other sites
 *   UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN (or KV_REST_API_URL / KV_REST_API_TOKEN)
 *                        optional  shared rate limits across instances (Upstash Redis from the Vercel Marketplace)
 *
 * Abuse limits: top-up to a fixed target only (never a fixed gift), one top-up per address every 10 min,
 * 5 per IP per hour, a daily global cap, and the funder wallet should only hold a small amount anyway.
 */
import { JsonRpcProvider, Wallet, formatEther, getAddress, isAddress, parseEther } from "ethers";

const SEPOLIA_CHAIN_ID = 11155111;
const ADDRESS_COOLDOWN_S = 10 * 60;
const IP_WINDOW_S = 60 * 60;

const env = (k: string) => (process.env[k] ?? "").trim();
const IP_MAX = Number(env("FUND_IP_MAX") || "10");

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

// ---------------------------------------------------------------- rate limits
// Upstash Redis (REST) when configured, otherwise a best-effort in-memory fallback (per instance).
const redisUrl = env("UPSTASH_REDIS_REST_URL") || env("KV_REST_API_URL");
const redisToken = env("UPSTASH_REDIS_REST_TOKEN") || env("KV_REST_API_TOKEN");
const memory = new Map<string, { n: number; until: number }>();

/** Increments a counter that expires after `ttl` seconds and returns its new value. */
async function hit(key: string, ttl: number): Promise<number> {
  if (redisUrl && redisToken) {
    const res = await fetch(`${redisUrl}/pipeline`, {
      method: "POST",
      headers: { authorization: `Bearer ${redisToken}`, "content-type": "application/json" },
      body: JSON.stringify([
        ["INCR", key],
        ["EXPIRE", key, String(ttl), "NX"],
      ]),
    });
    if (!res.ok) throw new Error("rate limit store unavailable");
    const out = (await res.json()) as { result: number }[];
    return Number(out[0].result);
  }
  const now = Date.now();
  const cur = memory.get(key);
  if (!cur || cur.until < now) {
    memory.set(key, { n: 1, until: now + ttl * 1000 });
    return 1;
  }
  cur.n++;
  return cur.n;
}

/** Removes a counter (used when the top-up failed, so the player is not locked out). */
async function forget(key: string) {
  if (redisUrl && redisToken) {
    await fetch(`${redisUrl}/del/${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { authorization: `Bearer ${redisToken}` },
    }).catch(() => {});
  } else {
    memory.delete(key);
  }
}

// ---------------------------------------------------------------- funder (one send at a time per instance)
let funder: Wallet | null = null;
let queue: Promise<unknown> = Promise.resolve();

function getFunder(): Wallet {
  if (!funder) {
    const key = env("FUNDER_PRIVATE_KEY");
    if (!/^(0x)?[0-9a-fA-F]{64}$/.test(key)) throw new Error("funder not configured");
    const rpc = env("SEPOLIA_RPC_URL") || "https://ethereum-sepolia-rpc.publicnode.com";
    funder = new Wallet(key, new JsonRpcProvider(rpc, SEPOLIA_CHAIN_ID, { staticNetwork: true, cacheTimeout: -1 }));
  }
  return funder;
}

// Nonce tracked locally for a short while: public nodes can report a stale "pending" count right after a send.
let next = { nonce: -1, at: 0 };

function send(wallet: Wallet, to: string, value: bigint) {
  const job = async () => {
    const pending = await wallet.getNonce("pending");
    const nonce = next.nonce > pending && Date.now() - next.at < 30_000 ? next.nonce : pending;
    const tx = await wallet.sendTransaction({ to, value, nonce });
    next = { nonce: nonce + 1, at: Date.now() };
    return tx;
  };
  const p = queue.then(job, job);
  queue = p.catch(() => {});
  return p;
}

// ---------------------------------------------------------------- handler
export async function POST(request: Request): Promise<Response> {
  const allowed = env("ALLOWED_ORIGIN");
  if (allowed && request.headers.get("origin") !== allowed) return json(403, { error: "origin not allowed" });

  let address: string;
  try {
    const body = (await request.json()) as { address?: unknown };
    if (typeof body.address !== "string" || !isAddress(body.address)) throw new Error();
    address = getAddress(body.address);
  } catch {
    return json(400, { error: "invalid address" });
  }

  let wallet: Wallet;
  try {
    wallet = getFunder();
  } catch {
    return json(503, { error: "faucet not configured" });
  }
  const provider = wallet.provider!;
  const target = parseEther(env("FUND_TARGET_ETH") || "0.015");
  const min = parseEther(env("FUND_MIN_ETH") || "0.005");

  try {
    const [balance, code] = await Promise.all([provider.getBalance(address), provider.getCode(address)]);
    if (code !== "0x") return json(400, { error: "only player wallets can be funded" });
    if (balance >= min) return json(200, { funded: false, reason: "enough gas", balance: formatEther(balance) });

    const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
    const day = new Date().toISOString().slice(0, 10);
    if ((await hit(`fund:addr:${address}`, ADDRESS_COOLDOWN_S)) > 1) {
      return json(429, { error: "this wallet was funded recently, try again later" });
    }
    if ((await hit(`fund:ip:${ip}`, IP_WINDOW_S)) > IP_MAX) return json(429, { error: "too many requests" });
    if ((await hit(`fund:day:${day}`, 2 * 86400)) > Number(env("FUND_DAILY_MAX") || "300")) {
      return json(429, { error: "daily faucet limit reached" });
    }

    const amount = target - balance;
    try {
      const tx = await send(wallet, address, amount);
      return json(200, { funded: true, txHash: tx.hash, amount: formatEther(amount) });
    } catch (e) {
      await forget(`fund:addr:${address}`);
      throw e;
    }
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "INSUFFICIENT_FUNDS") return json(503, { error: "faucet is empty, please come back later" });
    console.error("fund failed:", code ?? e);
    return json(502, { error: "funding failed, try again" });
  }
}

export async function GET(): Promise<Response> {
  return json(405, { error: "use POST" });
}
