import { useEffect, useState } from "react";
import type { Contract, Signer } from "ethers";
import { motion } from "framer-motion";
import type { RoomData } from "../types";
import { PLAYERS, SEATS } from "../boats";
import { errMsg, same, short, SEAT_COLORS } from "../utils";
import { SeatGlyph } from "../icons";
import Disclaimer from "../components/Disclaimer";
import { addBotsAndStart } from "../bots";

type Props = { contract: Contract; room: RoomData; me: string; onBack: () => void };

/** Shown while the room is not full (phase 0). Empty seats can be filled with AI players, then "Start game". */
export default function WaitingRoom({ contract, room, me, onBack }: Props) {
  const [copied, setCopied] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aiSeats, setAiSeats] = useState(0); // AI players reserved in this browser (they join on "Start game")
  const [starting, setStarting] = useState<string | null>(null);
  const seated = room.players.slice(0, room.playerCount).some((p) => same(p, me));
  const free = PLAYERS - room.playerCount;
  const ai = Math.min(aiSeats, free); // a human may have taken a reserved seat meanwhile

  useEffect(() => {
    if (aiSeats > free) setAiSeats(free);
  }, [aiSeats, free]);

  async function start() {
    setError(null);
    try {
      await addBotsAndStart(room.id, ai, contract.runner as unknown as Signer, setStarting);
      setStarting("Starting the game…");
    } catch (e) {
      setError(errMsg(e));
      setStarting(null);
    }
  }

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
            const isAi = !taken && seat < room.playerCount + ai;
            const addr = taken ? room.players[seat] : null;
            const filled = taken || isAi;
            return (
              <motion.div
                key={seat}
                className={`relative rounded-2xl p-5 text-center ${filled ? "" : "animate-pulse"}`}
                style={{
                  background: filled ? "rgba(255,255,255,0.1)" : "rgba(255,255,255,0.03)",
                  border: `2px ${taken ? "solid" : "dashed"} ${filled ? SEAT_COLORS[seat] : "var(--glass-border)"}`,
                  boxShadow: filled ? `0 0 22px ${SEAT_COLORS[seat]}55` : "none",
                }}
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: seat * 0.08 }}
              >
                {isAi && !starting && (
                  <button
                    className="ai-remove"
                    title="Remove this AI"
                    aria-label="Remove this AI"
                    onClick={() => setAiSeats((n) => Math.max(0, Math.min(n, free) - 1))}
                  >
                    ×
                  </button>
                )}
                <div className="flex justify-center py-1">
                  {filled ? (
                    <SeatGlyph seat={seat} size={50} />
                  ) : (
                    <span className="text-4xl" style={{ color: "var(--text-soft)" }}>
                      ◌
                    </span>
                  )}
                </div>
                <div className="mt-2 font-bold">
                  {taken ? (same(addr, me) ? "You" : short(addr!)) : isAi ? "AI player" : "Waiting…"}
                </div>
                <div className="text-xs" style={{ color: "var(--text-soft)" }}>
                  Seat {seat + 1}
                </div>
                {!filled && seated && !starting && seat === room.playerCount + ai && (
                  <button className="chip mt-3 cursor-pointer text-xs" onClick={() => setAiSeats(ai + 1)}>
                    ＋ Add an AI
                  </button>
                )}
              </motion.div>
            );
          })}
        </div>

        <div className="mt-6 text-center">
          {ai > 0 && room.playerCount + ai === PLAYERS ? (
            <button className="btn" onClick={start} disabled={starting !== null || !seated}>
              {starting ?? "Start game ►"}
            </button>
          ) : (
            <p style={{ color: "var(--text-soft)" }}>
              {room.playerCount + ai}/{PLAYERS} players. Invite friends or add AI players to fill the room. The game starts
              when the room is full.
            </p>
          )}
          {starting && (
            <p className="mt-2 text-xs" style={{ color: "var(--text-soft)" }}>
              Keep this tab open: your browser plays for the AI players.
            </p>
          )}
        </div>
      </div>

      <Disclaimer className="mt-6" />
    </div>
  );
}