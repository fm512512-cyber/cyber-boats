import { useState } from "react";
import type { Contract } from "ethers";
import { motion } from "framer-motion";
import type { RoomData } from "../types";
import { PLAYERS, SEATS } from "../boats";
import { errMsg, same, short, SEAT_COLORS } from "../utils";
import { SeatGlyph } from "../icons";
import Disclaimer from "../components/Disclaimer";

type Props = { contract: Contract; room: RoomData; me: string; onBack: () => void };

/** Shown while the room is not full (phase 0). When the 4th player joins, everybody moves to the game. */
export default function WaitingRoom({ contract, room, me, onBack }: Props) {
  const [copied, setCopied] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function leave() {
    setError(null);
    setLeaving(true);
    try {
      await (await contract.leaveRoom(room.id)).wait();
      onBack();
    } catch (e) {
      setError(errMsg(e));
      setLeaving(false);
    }
  }

  function copyLink() {
    navigator.clipboard.writeText(`${window.location.origin}/#room=${room.id}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="mx-auto w-full max-w-2xl">
      <button className="chip mb-4 cursor-pointer" onClick={onBack}>
        ← Rooms
      </button>
      <div className="glass p-8">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-2xl font-bold">Room #{room.id}</h2>
            <p style={{ color: "var(--text-soft)" }}>Waiting for players</p>
          </div>
          <div className="flex gap-2">
            <button className="chip cursor-pointer" onClick={copyLink}>
              {copied ? "✓ Link copied" : "⌁ Invite a friend"}
            </button>
            <button className="chip cursor-pointer" onClick={leave} disabled={leaving}>
              {leaving ? "Leaving…" : "Leave room"}
            </button>
          </div>
        </div>

        {error && (
          <p className="mt-3 text-sm" style={{ color: "var(--danger)" }}>
            {error}
          </p>
        )}

        <div className="mt-6 grid grid-cols-3 gap-4">
          {SEATS.map((seat) => {
            const taken = seat < room.playerCount;
            const addr = taken ? room.players[seat] : null;
            return (
              <motion.div
                key={seat}
                className={`rounded-2xl p-5 text-center ${taken ? "" : "animate-pulse"}`}
                style={{
                  background: taken ? "rgba(255,255,255,0.1)" : "rgba(255,255,255,0.03)",
                  border: `2px ${taken ? "solid" : "dashed"} ${taken ? SEAT_COLORS[seat] : "var(--glass-border)"}`,
                  boxShadow: taken ? `0 0 22px ${SEAT_COLORS[seat]}55` : "none",
                }}
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: seat * 0.08 }}
              >
                <div className="flex justify-center py-1">
                  {taken ? (
                    <SeatGlyph seat={seat} size={50} />
                  ) : (
                    <span className="text-4xl" style={{ color: "var(--text-soft)" }}>
                      ◌
                    </span>
                  )}
                </div>
                <div className="mt-2 font-bold">
                  {taken ? (same(addr, me) ? "You" : short(addr!)) : "Waiting…"}
                </div>
                <div className="text-xs" style={{ color: "var(--text-soft)" }}>
                  Seat {seat + 1}
                </div>
              </motion.div>
            );
          })}
        </div>

        <p className="mt-6 text-center" style={{ color: "var(--text-soft)" }}>
          {room.playerCount}/{PLAYERS} players. The game starts automatically when the room is full.
        </p>
      </div>

      <Disclaimer className="mt-6" />
    </div>
  );
}