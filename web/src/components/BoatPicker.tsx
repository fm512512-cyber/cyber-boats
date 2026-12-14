import { useEffect, useRef, useState } from "react";
import type { Contract } from "ethers";
import { AUGMENTS, augKey, augmentsCost } from "../augments";
import { BOATS, PLAYERS, SEATS } from "../boats";
import { readContract } from "../chain";
import { CONTRACT_ADDRESS } from "../config";
import { encryptChoices, publicDecrypt } from "../fhe";
import type { RoomData } from "../types";
import { errMsg, same, withRetry, SEAT_COLORS } from "../utils";
import { AugmentIcon, BoatIcon, SeatGlyph } from "../icons";

type Props = { contract: Contract; me: string; room: RoomData; now: number; gold: number | null };

/** Step 1: pick a boat + optional secret augmentations, confirm everything in ONE transaction. */
export default function BoatPicker({ contract, me, room, now, gold }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [boat, setBoat] = useState<number | null>(null);
  const [augs, setAugs] = useState(0); // bit mask of the augmentations I want
  const busyRef = useRef(false); // avoids two automatic attempts at the same time
  const phase2At = useRef<number | null>(null);

  const mySeat = room.players.findIndex((p) => same(p, me));
  const [sent, setSent] = useState<number | null>(null); // room id of a confirmed choice (survives stale refreshes)
  const iPicked = mySeat >= 0 && ((room.pickMask & (1 << mySeat)) !== 0 || sent === room.id);
  const picks = SEATS.filter((s) => (room.pickMask & (1 << s)) !== 0).length;
  const waiting = now < room.startAt;
  const left = Math.max(0, room.deadline - now);
  const canEdit = room.phase === 1 && mySeat >= 0 && !waiting && !iPicked && !busy;
  const cost = augmentsCost(augs);
  const tooExpensive = gold !== null && cost > gold;

  async function confirm() {
    if (boat === null) return;
    setError(null);
    let iClosedThePhase = false;
    setBusy("Encrypting your choices in the browser…");
    try {
      await withRetry(async () => {
        setBusy("Encrypting your choices in the browser…");
        const { boat: b, augs: a, proof } = await encryptChoices(me, boat, augs);
        setBusy("Sending your encrypted choices (≈ 20 s)…");
        await (await contract.chooseBoat(room.id, b, a, proof)).wait();
      }, ["AlreadyChose"]);
      setSent(room.id);
      // The last confirmation closes the phase in the same transaction: its sender reveals the boats right away.
      iClosedThePhase = Number((await contract.getRoom(room.id)).phase) === 2;
      try {
        localStorage.setItem(augKey(CONTRACT_ADDRESS, room.id, me), String(augs));
      } catch {
        /* private mode */
      }
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(null);
    }
    if (iClosedThePhase) reveal(true);
  }

  // Reveal: forces the end of the picking phase if someone is absent, then decrypts and checks the proof.
  async function reveal(auto = false) {
    if (busyRef.current) return;
    busyRef.current = true;
    setError(null);
    setBusy("Revealing the boats…");
    try {
      let phase = Number((await contract.getRoom(room.id)).phase);
      if (phase === 1) {
        await (await contract.forceReveal(room.id)).wait();
        phase = 2;
      }
      if (phase === 2) {
        setBusy("Verifiable public decryption (KMS)…");
        const handles: string[] = [...(await contract.getEncryptedBoats(room.id))];
        const { clear, proof } = await publicDecrypt(handles);
        setBusy("Verifying the proof onchain…");
        await (await contract.finalizeBoats(room.id, clear, proof)).wait();
      }
    } catch (e) {
      const p = Number((await readContract.getRoom(room.id)).phase);
      if (!(auto && p >= 3)) setError(errMsg(e));
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  }

  // Automatic reveal: seat 1 right away, the others 8 s apart. It keeps retrying until the phase changes.
  useEffect(() => {
    if (room.phase !== 2 || mySeat < 0) {
      phase2At.current = null;
      return;
    }
    if (phase2At.current === null) phase2At.current = Date.now();
    const t = setInterval(() => {
      if (phase2At.current !== null && Date.now() - phase2At.current >= 8000 + mySeat * 6000) reveal(true);
    }, 3000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.phase, mySeat]);

  // Time is over and somebody did not confirm: any player closes the picking phase (missing players get
  // the first boat and no augmentation). It keeps retrying every few seconds, so a slightly early attempt is harmless.
  useEffect(() => {
    if (room.phase !== 1 || mySeat < 0) return;
    const t = setInterval(() => {
      if (Date.now() / 1000 > room.deadline + 3 + mySeat * 4) reveal(true);
    }, 3000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.phase, room.deadline, mySeat]);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          {SEATS.map((seat) => {
            const done = (room.pickMask & (1 << seat)) !== 0;
            return (
              <span key={seat} className="chip" style={{ borderColor: done ? SEAT_COLORS[seat] : "var(--glass-border)" }}>
                <SeatGlyph seat={seat} size={16} /> {seat === mySeat ? "You" : `Player ${seat + 1}`} · {done ? "◈ locked" : "choosing…"}
              </span>
            );
          })}
        </div>
        {room.phase === 1 && !waiting && <span className="chip">◷ {left}s</span>}
      </div>

      {room.phase === 1 && (
        <>
          <p className="my-2 text-sm font-bold" style={{ color: "var(--gold)" }}>
            {mySeat < 0
              ? "Spectating: players are choosing their boats."
              : waiting
                ? "Get ready…"
                : iPicked
                  ? `✓ Your choices are locked and encrypted. Waiting for the others (${picks}/${PLAYERS})…`
                  : "1) Pick a boat   2) Add secret augmentations (optional)   3) Confirm"}
          </p>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {BOATS.map((b) => (
              <button
                key={b.id}
                disabled={!canEdit}
                onClick={() => setBoat(b.id)}
                className="rounded-xl p-2 text-center"
                style={{
                  border: `2px solid ${b.color}`,
                  background: boat === b.id ? `${b.color}44` : "rgba(255,255,255,0.08)",
                  color: "var(--text)",
                  cursor: canEdit ? "pointer" : "default",
                  opacity: canEdit || boat === b.id ? 1 : 0.55,
                  boxShadow: boat === b.id ? `0 0 16px ${b.color}99` : "none",
                }}
              >
                <div className="flex justify-center">
                  <BoatIcon id={b.id} size={30} />
                </div>
                <span className="font-bold">{b.name}</span>
                <div className="text-xs" style={{ color: "var(--text-soft)" }}>
                  {b.perk}
                </div>
              </button>
            ))}
          </div>

          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {AUGMENTS.map((a) => {
              const on = (augs & a.bit) !== 0;
              return (
                <button
                  key={a.id}
                  disabled={!canEdit}
                  onClick={() => setAugs(augs ^ a.bit)}
                  className="rounded-xl p-2 text-left"
                  style={{
                    border: `2px ${on ? "solid" : "dashed"} ${on ? "var(--gold)" : "var(--glass-border)"}`,
                    background: on ? "rgba(246,196,83,0.18)" : "rgba(255,255,255,0.05)",
                    color: "var(--text)",
                    cursor: canEdit ? "pointer" : "default",
                  }}
                >
                  <span className="font-bold">
                    <AugmentIcon id={a.id} size={20} className="inline align-middle" /> {a.name}
                  </span>{" "}
                  <span style={{ color: "var(--gold)" }}>· {a.cost} GOLD {on ? "✓" : ""}</span>
                  <div className="text-xs" style={{ color: "var(--text-soft)" }}>
                    {a.text}
                  </div>
                </button>
              );
            })}
          </div>

          {mySeat >= 0 && !iPicked && !waiting && (
            <div className="mt-2 flex flex-wrap items-center gap-4">
              <button className="btn" onClick={confirm} disabled={!canEdit || boat === null || tooExpensive}>
                Confirm my choices ◈
              </button>
              <span className="text-sm" style={{ color: tooExpensive ? "var(--danger)" : "var(--text-soft)" }}>
                Augmentations: {cost} GOLD
                {gold === null
                  ? " · click “Show my GOLD” below to check your budget (if you can't afford them all, you get none)"
                  : ` · you own ${gold}${tooExpensive ? " (too expensive!)" : ""}`}
              </span>
            </div>
          )}
        </>
      )}

      {room.phase === 2 && (
        <div className="mt-4">
          <p className="text-sm font-bold" style={{ color: "var(--gold)" }}>
            All choices are locked. Revealing the boats (not the augmentations!) with a verifiable decryption…
          </p>
          <button className="chip mt-2 cursor-pointer" onClick={() => reveal()} disabled={busy !== null}>
            Reveal the boats
          </button>
          <span className="ml-3 text-xs" style={{ color: "var(--text-soft)" }}>
            Automatic. Any player can also trigger it.
          </span>
        </div>
      )}

      {busy && (
        <p className="mt-2 text-sm font-bold" style={{ color: "var(--gold)" }}>
          ◌ {busy}
        </p>
      )}
      {error && (
        <p className="mt-2 text-sm" style={{ color: "var(--danger)" }}>
          {error}
        </p>
      )}
    </div>
  );
}