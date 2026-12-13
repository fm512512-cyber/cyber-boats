import { motion } from "framer-motion";
import type { RoomData } from "../types";
import { BOATS, SEATS, TRACK_LENGTH } from "../boats";
import { BoatIcon, Medal, SeatGlyph } from "../icons";
import { same, SEAT_COLORS } from "../utils";

type Props = { room: RoomData; me: string; onBack: () => void; onClose: () => void };

// Permanent starting-GOLD change per place (must match _recordResults in BoatRace.sol).
const BONUS = ["+2 GOLD for your next games", "No change", "−1 GOLD for your next games"];
const PLACE = ["1st", "2nd", "3rd"];

/** Final ranking: arrived boats in arrival order, then the others by distance. */
export function finalRanking(room: RoomData): number[] {
  const order = room.finishOrder.slice(0, room.arrivedCount);
  const rest = SEATS.filter((s) => !order.includes(s)).sort((a, b) => room.position[b] - room.position[a]);
  return [...order, ...rest];
}

/** End-of-race screen: podium of the 3 players and a way back to the main menu. */
export default function RaceResult({ room, me, onBack, onClose }: Props) {
  const ranking = finalRanking(room);
  const myPlace = ranking.findIndex((s) => same(room.players[s], me));
  const title = myPlace === 0 ? "VICTORY" : myPlace > 0 ? `You finished ${PLACE[myPlace]}` : "Race finished";
  // podium order on screen: 2nd, 1st, 3rd
  const podium = [1, 0, 2].filter((p) => p < ranking.length);

  return (
    <div className="result-backdrop">
      <motion.div
        className="result-card glass"
        initial={{ opacity: 0, scale: 0.9, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.5, ease: "easeOut" }}
      >
        <div className={`result-title ${myPlace === 0 ? "result-win" : ""}`}>{title}</div>
        <p className="mt-1 text-sm" style={{ color: "var(--text-soft)" }}>
          Room #{room.id} · final ranking
        </p>

        <div className="podium">
          {podium.map((place, i) => {
            const seat = ranking[place];
            const boat = BOATS[room.boatOf[seat]];
            const mine = same(room.players[seat], me);
            return (
              <motion.div
                key={seat}
                className={`podium-col podium-${place + 1} ${mine ? "podium-me" : ""}`}
                style={{ ["--seat" as string]: SEAT_COLORS[seat] }}
                initial={{ opacity: 0, y: 40 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3 + i * 0.15, duration: 0.45, ease: "easeOut" }}
              >
                <div className="podium-boat">{boat ? <BoatIcon id={boat.id} size={54} /> : <SeatGlyph seat={seat} size={40} />}</div>
                <div className="podium-name">
                  <SeatGlyph seat={seat} size={16} /> {mine ? "You" : `Player ${seat + 1}`}
                </div>
                <div className="text-xs" style={{ color: "var(--text-soft)" }}>
                  {boat?.name} · {room.arrived[seat] ? "arrived" : `${Math.min(room.position[seat], TRACK_LENGTH)} m`}
                </div>
                <div className="podium-step">
                  <Medal n={place} size={30} />
                  <span>{PLACE[place]}</span>
                </div>
                <div className="podium-bonus">{BONUS[place]}</div>
              </motion.div>
            );
          })}
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button className="btn" onClick={onBack}>
            ← Back to main menu
          </button>
          <button className="chip cursor-pointer" onClick={onClose}>
            View the board
          </button>
        </div>
      </motion.div>
    </div>
  );
}
