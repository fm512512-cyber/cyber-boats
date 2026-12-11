import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import CodeRain from "./components/CodeRain";
import Disclaimer from "./components/Disclaimer";
import Lobby from "./screens/Lobby";
import Room from "./screens/Room";
import { Logo } from "./icons";
import { useWallet } from "./useWallet";
import { short } from "./utils";
import { preloadFhe } from "./fhe";
import { readContract } from "./chain";
import { PLAYERS } from "./boats";

const readHash = () => {
  const m = window.location.hash.match(/room=(\d+)/);
  return m ? Number(m[1]) : null;
};

export default function App() {
  const wallet = useWallet();
  const [roomId, setRoomId] = useState<number | null>(readHash());
  const [chainPlayers, setChainPlayers] = useState<number | null>(null);

  // Safety check: the deployed contract must expect the same number of players as this front.
  useEffect(() => {
    readContract
      .PLAYERS()
      .then((n: bigint) => setChainPlayers(Number(n)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (wallet.address) preloadFhe(wallet.address);
  }, [wallet.address]);

  useEffect(() => {
    const onHash = () => setRoomId(readHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const openRoom = (id: number) => {
    window.location.hash = `room=${id}`;
  };
  const backToLobby = () => {
    window.location.hash = "";
  };

  const outdated = chainPlayers !== null && chainPlayers !== PLAYERS;

  // ----- Not connected yet: welcome screen
  if (!wallet.address || !wallet.contract || !wallet.token) {
    return (
      <div className="relative flex min-h-full flex-col items-center justify-center px-4">
        <CodeRain />
        <motion.div
          className="glass relative z-10 w-full max-w-lg p-10 text-center"
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: "easeOut" }}
        >
          <div className="bob flex justify-center">
            <Logo size={74} />
          </div>
          <h1 className="title flicker mt-3 text-6xl">CY-BOATS</h1>
          <p className="mt-3 text-sm uppercase tracking-[0.28em]" style={{ color: "var(--neon-c)", textShadow: "0 0 10px rgba(53,216,255,.7)" }}>
            Encrypted regatta
          </p>
          <p className="mt-3" style={{ color: "var(--text-soft)" }}>
            Secret bids. Hidden fleet. 3 players, 1 chain, zero peeking.
            <br />
            Powered by Zama FHE.
          </p>

          <div className="mt-8">
            <button className="btn" onClick={wallet.connect} disabled={wallet.busy}>
              {wallet.busy ? "Connecting…" : "Connect wallet"}
            </button>
            {wallet.error && (
              <p className="mt-4 text-sm" style={{ color: "var(--danger)" }}>
                {wallet.error}
              </p>
            )}
          </div>

          <Disclaimer className="mt-8 text-left" />
        </motion.div>
      </div>
    );
  }

  // ----- Connected: tiny info stack in the top-right corner, everything else is the page
  return (
    <div className="relative min-h-full px-3 pt-2">
      <CodeRain />
      <header className="fixed right-3 top-2 z-50 flex flex-col items-end gap-1">
        <button className="brand cursor-pointer" onClick={backToLobby}>
          <Logo size={20} /> CY-BOATS
        </button>
        <span className="chip text-xs">
          <span className="dot" /> {short(wallet.address)}
        </span>
        <span className="chip text-xs">{wallet.balance} ETH</span>
      </header>

      {outdated && (
        <div
          className="fixed left-1/2 top-2 z-50 -translate-x-1/2 px-4 py-2 text-xs font-bold"
          style={{ background: "rgba(255,75,110,0.92)", color: "#2a0008" }}
        >
          The deployed contract expects {chainPlayers} players but the game is set to {PLAYERS}. Redeploy the contract
          and update CONTRACT_ADDRESS in config.ts.
        </div>
      )}

      <main className="relative z-10">
        {roomId === null ? (
          <div className="pb-28 pt-12">
            <Lobby contract={wallet.contract} token={wallet.token} me={wallet.address} onOpen={openRoom} />
          </div>
        ) : (
          <Room contract={wallet.contract} token={wallet.token} me={wallet.address} roomId={roomId} onBack={backToLobby} />
        )}
      </main>
    </div>
  );
}