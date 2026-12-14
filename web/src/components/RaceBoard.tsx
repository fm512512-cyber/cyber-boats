import { memo } from "react";
import type { RoomData } from "../types";
import { BOATS, COLUMNS, SEATS, TRACK_LENGTH } from "../boats";
import { BoatIcon, Medal, SeatGlyph } from "../icons";
import { same, SEAT_COLORS } from "../utils";
import OceanLines from "./OceanLines";
import { roomBotAddresses } from "../bots";

/** One column per 40 m, the boats race inside it. Restyle in index.css (.board, .col, .boat). */
function RaceBoard({ room, me }: { room: RoomData; me: string }) {
  const revealed = room.phase >= 3; // boats are secret until everybody has chosen
  const lockText = (seat: number) => ((room.pickMask & (1 << seat)) !== 0 ? "Boat locked in" : "Choosing a boat…");
  const rank = (seat: number) => room.finishOrder.slice(0, room.arrivedCount).indexOf(seat);
  const myBots = roomBotAddresses(room.id); // AI players driven by this browser

  return (
    <div className="board glass">
      <div className="board-labels">
        <div className="board-corner" />
        {SEATS.map((seat) => {
          const boat = revealed ? BOATS[room.boatOf[seat]] : null;
          return (
            <div
              key={seat}
              className={`lane-label ${same(room.players[seat], me) ? "my-lane-label" : ""}`}
              style={{ borderLeftColor: SEAT_COLORS[seat] }}
            >
              <SeatGlyph seat={seat} size={26} />
              <div className="min-w-0">
                <div className="text-sm font-bold">
                  {same(room.players[seat], me) ? "You" : `Player ${seat + 1}`}
                  {myBots.includes(room.players[seat]?.toLowerCase()) ? " (AI)" : ""}
                  {boat ? ` · ${boat.name}` : ""}
                </div>
                <div className="text-xs leading-tight" style={{ color: "var(--text-soft)" }}>
                  {boat ? boat.perk : lockText(seat)}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="board-track" style={{ gridTemplateColumns: `repeat(${COLUMNS}, 1fr)` }}>
        <OceanLines />
        {Array.from({ length: COLUMNS }, (_, i) => (
          <div key={i} className={`col ${i === 0 ? "col-start" : ""} ${i === COLUMNS - 1 ? "col-finish" : ""}`}>
            <div className="col-head">
              {i === COLUMNS - 1 ? "END" : i === 0 ? "0 m" : i % 5 === 0 ? `${(i * TRACK_LENGTH) / COLUMNS} m` : ""}
            </div>
            <div className="col-body" />
          </div>
        ))}
        <div className="boat-layer">
          {SEATS.map((seat) => {
            const boat = revealed ? BOATS[room.boatOf[seat]] : null;
            const pos = Math.min(room.position[seat], TRACK_LENGTH);
            const r = rank(seat);
            return (
              <div key={seat} className={`boat-row ${same(room.players[seat], me) ? "my-lane" : ""}`}>
                <div
                  className="boat"
                  style={{ left: `${(pos / TRACK_LENGTH) * (100 - 100 / COLUMNS)}%`, width: `${100 / COLUMNS}%` }}
                >
                  <span className="boat-wake" style={{ background: `linear-gradient(90deg, transparent, ${SEAT_COLORS[seat]})` }} />
                  <span className="boat-icon">
                    {boat ? <BoatIcon id={boat.id} size={38} /> : <SeatGlyph seat={seat} size={30} />}
                  </span>
                  <span className="boat-meters">{pos} m</span>
                  {r >= 0 && (
                    <span className="medal">
                      <Medal n={r} size={20} />
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// Re-rendered only when the room (or the replayed view) changes, not on every clock tick.
export default memo(RaceBoard);
