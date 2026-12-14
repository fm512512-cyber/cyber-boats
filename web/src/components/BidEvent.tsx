import { useEffect, useRef, useState } from "react";
import type { Contract } from "ethers";
import { PLAYERS, SEATS } from "../boats";
import { HACK_BOOST, HACK_PENALTY } from "../events";
import { readContract } from "../chain";
import { encryptBid, publicDecrypt } from "../fhe";
import type { RoomData } from "../types";
import { errMsg, same, withRetry, SEAT_COLORS } from "../utils";
import { SeatGlyph } from "../icons";

type Kind = "pirates" | "hackathon";
type Props = { kind: Kind; contract: Contract; me: string; room: RoomData; gold: number | null; now: number };

// Phases of the contract (BoatRace.sol): bids / reveal
const CFG = {
  pirates: { bid: 4, reveal: 5, button: "Reveal the victim", hint: "Bid too low and the pirates take you; bid too high and you lose GOLD you could use later." },
  hackathon: {
    bid: 10,
    reveal: 11,
    button: "Reveal the ranking",
    hint: `Highest bid wins ${HACK_BOOST} m. The middle bid takes the highest bid. The lowest bid loses ${HACK_PENALTY} m.`,
  },
} as const;

/** Event with secret GOLD bids (pirates, hackathon). The last bid closes the round, its sender reveals the result. */
export default function BidEvent({ kind, contract, me, room, gold, now }: Props) {
  const cfg = CFG[kind];
  const [bid, setBid] = useState(10);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);
  const since = useRef<number | null>(null); // when the reveal phase was first seen

  const mySeat = room.players.findIndex((p) => same(p, me));
  // "sent" survives a stale refresh of the room: once our bid is confirmed, the form never comes back for this event
  const roundKey = `${room.id}:${cfg.bid}:${room.turn}`;
  const [sent, setSent] = useState<string | null>(null);
  const iBid = mySeat >= 0 && ((room.bidMask & (1 << mySeat)) !== 0 || sent === roundKey);
  const left = Math.max(0, room.deadline - now);
  const expired = room.deadline > 0 && now > room.deadline;
  const revealing = room.phase === cfg.reveal;
  const maxBid = gold ?? 50;
  const shownBid = Math.min(bid, maxBid);

  async function settle(auto = false) {
    if (busyRef.current) return;
    busyRef.current = true;
    setError(null);
    setBusy("Counting the bids…");
    try {
      let phase = Number((await contract.getRoom(room.id)).phase);
      if (phase === cfg.bid) {
        // somebody did not bid and the time is over: close the round first
        setBusy("Closing the bids (≈ 20 s)…");
        await (await contract.closeBidding(room.id)).wait();
        phase = cfg.reveal;
      }
      if (phase === cfg.reveal) {
        setBusy("Verifiable public decryption (KMS)…");
        const handles: string[] =
          kind === "pirates"
            ? [await contract.getEncryptedLoser(room.id)]
            : [...(await contract.getEncryptedRanks(room.id))];
        const { clear, proof } = await publicDecrypt(handles);
        setBusy("Verifying the proof onchain…");
        const tx =
          kind === "pirates"
            ? await contract.finalizePirates(room.id, clear, proof)
            : await contract.finalizeHackathon(room.id, clear, proof);
        await tx.wait();
      }
    } catch (e) {
      // another player may have finished already: no error shown in that case
      const p = Number((await readContract.getRoom(room.id)).phase);
      if (!(auto && p === 3)) setError(errMsg(e));
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  }

  async function placeBid() {
    setError(null);
    let iClosedTheRound = false;
    setBusy("Encrypting your bid in the browser…");
    try {
      await withRetry(async () => {
        setBusy("Encrypting your bid in the browser…");
        const { handle, proof } = await encryptBid(me, shownBid);
        setBusy("Sending your encrypted bid (≈ 15 s)…");
        await (await contract.placeBid(room.id, handle, proof)).wait();
      }, ["AlreadyBid"]);
      setSent(roundKey);
      // The last bid closes the round in the same transaction: its sender reveals the result right away.
      iClosedTheRound = Number((await contract.getRoom(room.id)).phase) === cfg.reveal;
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(null);
    }
    if (iClosedTheRound) settle(true);
  }

  // Fallbacks, retried every few seconds until the phase changes:
  // - result not revealed yet: the other seats take over after 8 s + 6 s per seat
  // - somebody is absent: after the deadline anyone closes the round and reveals
  useEffect(() => {
    if (mySeat < 0) return;
    if (revealing) {
      if (since.current === null) since.current = Date.now();
    } else {
      since.current = null;
    }
    const t = setInterval(() => {
      const ok = revealing
        ? since.current !== null && Date.now() - since.current >= 8000 + mySeat * 6000
        : room.phase === cfg.bid && Date.now() / 1000 > room.deadline + 3 + mySeat * 4;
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
            const done = (room.bidMask & (1 << seat)) !== 0 || revealing;
            return (
              <span key={seat} className="chip" style={{ borderColor: done ? SEAT_COLORS[seat] : "var(--glass-border)" }}>
                <SeatGlyph seat={seat} size={16} /> {seat === mySeat ? "You" : `Player ${seat + 1}`} · {done ? "◈ bid sent" : "thinking…"}
              </span>
            );
          })}
        </div>
        {room.phase === cfg.bid && room.deadline > 0 && (
          <span className="chip">◷ {expired ? "Time's up" : `${left}s`}</span>
        )}
      </div>

      {room.phase === cfg.bid && mySeat >= 0 && !iBid && (
        <div className="mt-3">
          <div className="flex items-center gap-4">
            <div className="title w-28 text-center text-4xl">{shownBid}</div>
            <input
              type="range"
              min={0}
              max={maxBid}
              value={shownBid}
              onChange={(e) => setBid(Number(e.target.value))}
              className="flex-1"
              style={{ accentColor: "var(--gold)" }}
              disabled={busy !== null}
            />
            <button className="btn" onClick={placeBid} disabled={busy !== null}>
              Bid in secret ◈
            </button>
          </div>
          <p className="mt-2 text-xs" style={{ color: "var(--text-soft)" }}>
            {gold === null ? "Click “Show my GOLD” below to see your balance. " : `You own ${gold} GOLD. `}
            {cfg.hint}
          </p>
        </div>
      )}

      {room.phase === cfg.bid && iBid && (
        <p className="mt-3 font-bold" style={{ color: "var(--ok)" }}>
          ✓ Your bid is locked, encrypted. Waiting for the others ({room.roundCount}/{PLAYERS})…
        </p>
      )}

      {(revealing || (room.phase === cfg.bid && expired)) && (
        <div className="mt-3">
          <button className="chip cursor-pointer" onClick={() => settle()} disabled={busy !== null}>
            {cfg.button}
          </button>
          <span className="ml-3 text-xs" style={{ color: "var(--text-soft)" }}>
            Automatic: the last bidder reveals the result in one more transaction. Anyone can take over.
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