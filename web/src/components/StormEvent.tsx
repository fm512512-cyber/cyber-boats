import { useEffect, useRef, useState } from "react";
import type { Contract } from "ethers";
import { PLAYERS, SEATS } from "../boats";
import { readContract } from "../chain";
import { STORM_COST, STORM_DAMAGE } from "../events";
import { publicDecrypt } from "../fhe";
import type { RoomData } from "../types";
import { errMsg, same, withRetry, SEAT_COLORS } from "../utils";
import { SeatGlyph } from "../icons";

type Props = { contract: Contract; me: string; room: RoomData; gold: number | null; now: number };

/** Storm: go back, or pay the toll in GOLD (encrypted balance) to stay. */
export default function StormEvent({ contract, me, room, gold, now }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);
  const since = useRef<number | null>(null);

  const mySeat = room.players.findIndex((p) => same(p, me));
  const roundKey = `${room.id}:${room.turn}`;
  const [sent, setSent] = useState<string | null>(null);
  const iChose = mySeat >= 0 && ((room.bidMask & (1 << mySeat)) !== 0 || sent === roundKey);
  const left = Math.max(0, room.deadline - now);

  async function choose(pay: boolean) {
    setError(null);
    let iClosedTheRound = false;
    setBusy(pay ? "Paying the toll (encrypted)…" : "Sending your choice…");
    try {
      await withRetry(async () => {
        await (await contract.stormChoose(room.id, pay)).wait();
      }, ["AlreadyChose"]);
      setSent(roundKey);
      // The last choice closes the round in the same transaction: its sender reveals the result right away.
      iClosedTheRound = Number((await contract.getRoom(room.id)).phase) === 9;
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(null);
    }
    if (iClosedTheRound) settle(true);
  }

  async function settle(auto = false) {
    if (busyRef.current) return;
    busyRef.current = true;
    setError(null);
    setBusy("Closing the storm…");
    try {
      let phase = Number((await contract.getRoom(room.id)).phase);
      if (phase === 8) {
        await (await contract.forceStorm(room.id)).wait();
        phase = 9;
      }
      if (phase === 9) {
        setBusy("Verifiable public decryption (KMS)…");
        const handles: string[] = [...(await contract.getEncryptedStorm(room.id))];
        const { clear, proof } = await publicDecrypt(handles);
        setBusy("Verifying the proof onchain…");
        await (await contract.finalizeStorm(room.id, clear, proof)).wait();
      }
    } catch (e) {
      const p = Number((await readContract.getRoom(room.id)).phase);
      if (!(auto && p === 3)) setError(errMsg(e));
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  }

  // Automatic: reveal when everybody decided; if someone is absent, close after the deadline (keeps retrying).
  useEffect(() => {
    if (mySeat < 0) return;
    if (room.phase === 9) {
      if (since.current === null) since.current = Date.now();
    } else {
      since.current = null;
    }
    const t = setInterval(() => {
      const ok =
        room.phase === 9
          ? since.current !== null && Date.now() - since.current >= 8000 + mySeat * 6000
          : room.phase === 8 && Date.now() / 1000 > room.deadline + 3 + mySeat * 4;
      if (ok) settle(true);
    }, 3000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.phase, room.deadline, room.turn, mySeat]);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          {SEATS.map((seat) => {
            const done = (room.bidMask & (1 << seat)) !== 0 || room.phase === 9;
            return (
              <span
                key={seat}
                className="chip"
                style={{ borderColor: done ? SEAT_COLORS[seat] : "var(--glass-border)" }}
              >
                <SeatGlyph seat={seat} size={16} /> {seat === mySeat ? "You" : `Player ${seat + 1}`} · {done ? "✓ decided" : "thinking…"}
              </span>
            );
          })}
        </div>
        {room.phase === 8 && <span className="chip">◷ {left}s</span>}
      </div>

      {room.phase === 8 && mySeat >= 0 && !iChose && (
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <button className="btn" onClick={() => choose(true)} disabled={busy !== null}>
            Pay {STORM_COST} gold and stay
          </button>
          <button className="chip cursor-pointer text-base" onClick={() => choose(false)} disabled={busy !== null}>
            Go back {STORM_DAMAGE} m (free)
          </button>
          <span className="text-xs" style={{ color: "var(--text-soft)" }}>
            {gold === null ? "Click “Show my gold” below to see your balance." : `You own ${gold} gold.`} If you can't
            afford it, you go back anyway.
          </span>
        </div>
      )}

      {room.phase === 8 && iChose && (
        <p className="mt-4 font-bold" style={{ color: "var(--ok)" }}>
          ✓ Your choice is recorded. Waiting for the others…
        </p>
      )}

      {room.phase === 9 && (
        <div className="mt-4">
          <p className="text-sm font-bold" style={{ color: "var(--gold)" }}>
            Everyone decided ({PLAYERS}/{PLAYERS}). Checking who could afford the toll…
          </p>
          <button className="chip mt-2 cursor-pointer" onClick={() => settle()} disabled={busy !== null}>
            Reveal the result
          </button>
          <span className="ml-3 text-xs" style={{ color: "var(--text-soft)" }}>
            Automatic. Any player can also trigger it.
          </span>
        </div>
      )}

      {busy && (
        <p className="mt-3 text-sm font-bold" style={{ color: "var(--gold)" }}>
          ◌ {busy}
        </p>
      )}
      {error && (
        <p className="mt-3 text-sm" style={{ color: "var(--danger)" }}>
          {error}
        </p>
      )}
    </div>
  );
}