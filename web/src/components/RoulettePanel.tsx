import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import type { Contract } from "ethers";
import { readContract, readProvider } from "../chain";
import { EXPLORER_URL } from "../config";
import { EVENTS } from "../events";
import { publicDecrypt } from "../fhe";
import type { RoomData } from "../types";
import { errMsg, same } from "../utils";
import { EventIcon } from "../icons";

type Props = { contract: Contract; me: string; room: RoomData; now: number; result: number | null };

/** Wheel of events: waits 5 s, spins while the random number is revealed (verifiable), then lands on the event. */
export default function RoulettePanel({ contract, me, room, now, result }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const mySeat = room.players.findIndex((p) => same(p, me));
  const n = EVENTS.length;
  const seg = 360 / n;

  const waiting = room.phase === 7 && now < room.startAt;
  const mode: "wait" | "spin" | "land" = result !== null ? "land" : waiting ? "wait" : "spin";
  const target = result !== null ? 360 * 4 - (result + 0.5) * seg : 0;

  // Transaction that revealed this draw: its KMS proof was checked onchain, anyone can inspect it on Etherscan.
  const [proof, setProof] = useState<{ turn: number; tx: string } | null>(null);
  const proofTx = proof?.turn === room.turn ? proof.tx : null; // never show the link of a previous draw
  useEffect(() => {
    if (result === null) return;
    let alive = true;
    (async () => {
      try {
        const latest = await readProvider.getBlockNumber();
        const logs = await readContract.queryFilter(readContract.filters.EventDrawn(room.id), latest - 400);
        if (alive && logs.length > 0) setProof({ turn: room.turn, tx: logs[logs.length - 1].transactionHash });
      } catch {
        /* the link is a bonus: no error shown */
      }
    })();
    return () => {
      alive = false;
    };
  }, [result, room.id, room.turn]);

  async function resolve(auto = false) {
    if (busyRef.current) return;
    busyRef.current = true;
    setError(null);
    setBusy(true);
    try {
      const roll: string = await contract.getEncryptedRoll(room.id);
      const { clear, proof } = await publicDecrypt([roll]);
      await (await contract.finalizeRoulette(room.id, clear, proof)).wait();
    } catch (e) {
      const p = Number((await readContract.getRoom(room.id)).phase);
      if (!(auto && p !== 7)) setError(errMsg(e));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  // After the 5 s wait, seat 1 reveals the draw, the other seats 8 s apart if still needed (keeps retrying).
  useEffect(() => {
    if (room.phase !== 7 || mySeat < 0) return;
    const t = setInterval(() => {
      if (Date.now() / 1000 >= room.startAt + mySeat * 8) resolve(true);
    }, 3000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.phase, room.turn, room.startAt, mySeat]);

  // Dark tinted segments (so the neon event drawings stay visible) separated by thin gold lines.
  const stops = EVENTS.map(
    (e, i) => `${e.color}40 ${i * seg}deg ${(i + 1) * seg - 1.2}deg, #ffc447 ${(i + 1) * seg - 1.2}deg ${(i + 1) * seg}deg`,
  ).join(", ");

  return (
    <div className="flex items-center justify-center gap-10">
      <div className="wheel relative h-44 w-44 shrink-0">
        <div className="absolute -top-3 left-1/2 z-10 -translate-x-1/2 text-3xl" style={{ color: "var(--gold)" }}>
          ▼
        </div>
        {/* The spinning disc is clipped to its circle: its rotated box never changes the page size (no scrollbar flicker). */}
        <div className="wheel-clip">
          <motion.div
            key={mode}
            className="relative h-full w-full rounded-full"
            style={{
              background: `radial-gradient(circle, rgba(2,8,9,0.15) 0 22%, transparent 60%), conic-gradient(${stops}), #031416`,
              border: "5px solid var(--gold)",
              boxShadow: "inset 0 0 30px rgba(0,0,0,0.55)",
              willChange: "transform",
            }}
            initial={{ rotate: 0 }}
            animate={mode === "spin" ? { rotate: 360 } : mode === "land" ? { rotate: target } : { rotate: 0 }}
            transition={
              mode === "spin"
                ? { repeat: Infinity, ease: "linear", duration: 0.9 }
                : mode === "land"
                  ? { duration: 3.2, ease: [0.1, 0.7, 0.2, 1] }
                  : { duration: 0 }
            }
          >
            {EVENTS.map((e, i) => (
              <div
                key={e.id}
                className="absolute inset-0 flex items-start justify-center"
                style={{ transform: `rotate(${(i + 0.5) * seg}deg)` }}
              >
                <span className="wheel-slot">
                  <EventIcon id={e.id} size={44} />
                  <span className="wheel-label" style={{ color: e.color }}>
                    {e.name}
                  </span>
                </span>
              </div>
            ))}
            <div className="wheel-hub" />
          </motion.div>
        </div>
      </div>

      <div className="max-w-sm">
        <h3 className="title text-2xl">Wheel of events</h3>
        <p className="mt-1 text-sm" style={{ color: "var(--text-soft)" }}>
          {mode === "wait" && `The wheel spins in ${Math.max(0, room.startAt - now)}s…`}
          {mode === "spin" && "Drawing a random event onchain… The number is generated by the Zama protocol and verified."}
          {mode === "land" && result !== null && (
            <>
              <span className="text-xl font-bold" style={{ color: "var(--gold)" }}>
                <EventIcon id={result} size={28} className="mr-2 inline align-middle" />
                {EVENTS[result].name}!
              </span>
              {proofTx && (
                <a
                  className="mt-1 block text-xs underline"
                  style={{ color: "var(--neon-c)" }}
                  href={`${EXPLORER_URL}/tx/${proofTx}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Random draw verified onchain · View on Etherscan ↗
                </a>
              )}
            </>
          )}
        </p>
        {mode === "spin" && (
          <button className="chip mt-2 cursor-pointer" onClick={() => resolve()} disabled={busy}>
            {busy ? "◌ Revealing…" : "Reveal the draw"}
          </button>
        )}
        {error && (
          <p className="mt-2 text-sm" style={{ color: "var(--danger)" }}>
            {error}
          </p>
        )}
      </div>
    </div>
  );
}