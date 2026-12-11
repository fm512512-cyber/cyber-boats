import { useCallback, useEffect, useState } from "react";
import { BrowserProvider, Contract, formatEther } from "ethers";
import type { JsonRpcSigner } from "ethers";
import { CONTRACT_ADDRESS, SEPOLIA, TOKEN_ADDRESS } from "./config";
import { BOATRACE_ABI, TOKEN_ABI } from "./abi";

declare global {
  interface Window {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ethereum?: any;
  }
}

export type Wallet = {
  address: string | null;
  balance: string | null; // ETH Sepolia
  signer: JsonRpcSigner | null;
  contract: Contract | null; // game contract, bound to the signer (can send transactions)
  token: Contract | null; // GOLD token (ERC-7984), bound to the signer
  busy: boolean;
  error: string | null;
  connect: () => Promise<void>;
};

async function switchToSepolia() {
  try {
    await window.ethereum.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: SEPOLIA.chainIdHex }],
    });
  } catch (e) {
    const code = (e as { code?: number }).code;
    if (code === 4001) throw new Error("Network switch rejected.");
    throw new Error("Couldn't switch to Sepolia. Please switch manually in MetaMask.");
  }
}

export function useWallet(): Wallet {
  const [address, setAddress] = useState<string | null>(null);
  const [balance, setBalance] = useState<string | null>(null);
  const [signer, setSigner] = useState<JsonRpcSigner | null>(null);
  const [contract, setContract] = useState<Contract | null>(null);
  const [token, setToken] = useState<Contract | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setup = useCallback(async () => {
    const provider = new BrowserProvider(window.ethereum);
    const s = await provider.getSigner();
    const addr = await s.getAddress();
    const bal = await provider.getBalance(addr);
    setSigner(s);
    setAddress(addr);
    setBalance(Number(formatEther(bal)).toFixed(4));
    setContract(new Contract(CONTRACT_ADDRESS, BOATRACE_ABI, s));
    setToken(new Contract(TOKEN_ADDRESS, TOKEN_ABI, s));
  }, []);

  const connect = useCallback(async () => {
    setError(null);
    if (!window.ethereum) {
      setError("MetaMask not found. Install the extension and reload the page.");
      return;
    }
    setBusy(true);
    try {
      await window.ethereum.request({ method: "eth_requestAccounts" });
      await switchToSepolia();
      await setup();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Connection failed.");
    } finally {
      setBusy(false);
    }
  }, [setup]);

  // Reconnexion silencieuse si MetaMask est déjà autorisé + rechargement si compte/réseau change.
  useEffect(() => {
    const eth = window.ethereum;
    if (!eth) return;
    eth
      .request({ method: "eth_accounts" })
      .then(async (accounts: string[]) => {
        if (accounts.length === 0) return;
        const chain = await eth.request({ method: "eth_chainId" });
        if (chain === SEPOLIA.chainIdHex) await setup();
      })
      .catch(() => {});
    const reload = () => window.location.reload();
    eth.on?.("accountsChanged", reload);
    eth.on?.("chainChanged", reload);
    return () => {
      eth.removeListener?.("accountsChanged", reload);
      eth.removeListener?.("chainChanged", reload);
    };
  }, [setup]);

  return { address, balance, signer, contract, token, busy, error, connect };
}