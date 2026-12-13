import { useCallback, useEffect, useRef, useState } from "react";
import { Contract, formatEther, parseEther } from "ethers";
import type { Signer } from "ethers";
import { CONTRACT_ADDRESS, TOKEN_ADDRESS } from "./config";
import { BOATRACE_ABI, TOKEN_ABI } from "./abi";
import { readProvider } from "./chain";
import { hasSessionKey, loadSessionWallet } from "./sessionWallet";

// Below this Sepolia ETH balance the session wallet is considered out of gas.
export const LOW_GAS_ETH = parseEther("0.003");
const BALANCE_POLL_MS = 15_000;
// Automatic gas top-up by the Vercel function api/fund.ts (served by `vercel dev` / Vercel, not by `vite`).
const FUND_URL = "/api/fund";
const FUND_RETRY_MS = 60_000;

export type FundState = "idle" | "funding" | "error";

export type Wallet = {
  address: string | null;
  balance: string | null; // ETH Sepolia (session wallet), 4 decimals
  lowGas: boolean; // not enough Sepolia ETH to play
  signer: Signer | null;
  contract: Contract | null; // game contract, bound to the session wallet (can send transactions)
  token: Contract | null; // GOLD token (ERC-7984), bound to the session wallet
  busy: boolean;
  error: string | null;
  fund: FundState; // automatic gas top-up status
  fundError: string | null;
  connect: () => Promise<void>;
  refreshBalance: () => Promise<void>;
};

/** Session wallet created in the browser: no extension, no popup, every transaction is signed silently. */
export function useWallet(): Wallet {
  const [address, setAddress] = useState<string | null>(null);
  const [balanceWei, setBalanceWei] = useState<bigint | null>(null);
  const [signer, setSigner] = useState<Signer | null>(null);
  const [contract, setContract] = useState<Contract | null>(null);
  const [token, setToken] = useState<Contract | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fund, setFund] = useState<FundState>("idle");
  const [fundError, setFundError] = useState<string | null>(null);
  const lastFundTry = useRef(0);

  const connect = useCallback(async () => {
    setError(null);
    setBusy(true);
    try {
      const w = loadSessionWallet();
      setSigner(w);
      setAddress(w.address);
      setContract(new Contract(CONTRACT_ADDRESS, BOATRACE_ABI, w));
      setToken(new Contract(TOKEN_ADDRESS, TOKEN_ABI, w));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create the session wallet.");
    } finally {
      setBusy(false);
    }
  }, []);

  const refreshBalance = useCallback(async () => {
    if (!address) return;
    try {
      setBalanceWei(await readProvider.getBalance(address));
    } catch {
      /* keep the last known balance */
    }
  }, [address]);

  // Returning player: load the existing session wallet right away.
  useEffect(() => {
    if (hasSessionKey()) connect();
  }, [connect]);

  useEffect(() => {
    if (!address) return;
    refreshBalance();
    const t = setInterval(refreshBalance, BALANCE_POLL_MS);
    return () => clearInterval(t);
  }, [address, refreshBalance]);

  // Out of gas: ask the faucet for a top-up (at most once a minute), wait for it, refresh the balance.
  const low = balanceWei !== null && balanceWei < LOW_GAS_ETH;
  useEffect(() => {
    if (!address || !low || fund === "funding") return;
    const wait = lastFundTry.current + FUND_RETRY_MS - Date.now();
    const t = window.setTimeout(
      async () => {
        lastFundTry.current = Date.now();
        setFund("funding");
        setFundError(null);
        try {
          const res = await fetch(FUND_URL, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ address }),
          });
          const body = (await res.json().catch(() => ({}))) as { txHash?: string; error?: string };
          if (!res.ok) throw new Error(body.error ?? `Faucet unavailable (${res.status}).`);
          if (body.txHash) await readProvider.waitForTransaction(body.txHash, 1, 120_000);
          await refreshBalance();
          setFund("idle");
        } catch (e) {
          setFundError(e instanceof Error ? e.message : "Faucet unavailable.");
          setFund("error");
        }
      },
      Math.max(0, wait),
    );
    return () => window.clearTimeout(t);
  }, [address, low, fund, refreshBalance]);

  return {
    address,
    balance: balanceWei === null ? null : Number(formatEther(balanceWei)).toFixed(4),
    lowGas: low,
    signer,
    contract,
    token,
    busy,
    error,
    fund,
    fundError,
    connect,
    refreshBalance,
  };
}
