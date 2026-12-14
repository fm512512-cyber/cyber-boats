import { useEffect, useRef, useState } from "react";
import type { EventLog } from "ethers";
import { readContract, readProvider } from "./chain";
import { TRACK_LENGTH } from "./boats";
import type { RoomData } from "./types";

const FIRST_DELAY_MS = 1500; // before the first turn of a sequence is shown
const STEP_MS = 5000; // between two turns
const BOAT_MOVE_MS = 1600; // CSS transition of .boat (index.css)
const SETTLE_MS = 1200; // pause once the boats have stopped, before results / next step appear

/**
 * The room as it should look while the boats are only at `position`: a boat that arrived onchain but has not reached
 * the line on screen yet gets no medal, no banner and no ranking. Arrivals keep their onchain order.
 */
function atPositions(room: RoomData, position: number[], turn: number): RoomData {
  let arrivedCount = 0;
  while (arrivedCount < room.arrivedCount && position[room.finishOrder[arrivedCount]] >= TRACK_LENGTH) arrivedCount++;
  const shownArrivals = room.finishOrder.slice(0, arrivedCount);
  return {
    ...room,
    position,
    turn,
    arrivedCount,
    arrived: room.arrived.map((a, seat) => a && shownArrivals.includes(seat)),
  };
}

/**
 * One transaction plays 3 turns onchain. This hook replays them one by one on screen (5 s apart),
 * using the TurnAdvanced events (positions after each turn). Nobody has to confirm anything between turns.
 */
export function useReplay(room: RoomData): { view: RoomData; animating: boolean } {
  const [shown, setShown] = useState({ position: room.position, turn: room.turn });
  const [animating, setAnimating] = useState(false);
  const prev = useRef<RoomData>(room);
  const running = useRef(false);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    const p = prev.current;
    prev.current = room;

    if (room.id === p.id && room.turn > p.turn && room.turn - p.turn <= 3) {
      running.current = true;
      setAnimating(true);
      setShown({ position: p.position, turn: p.turn });
      (async () => {
        let steps: { turn: number; position: number[] }[] = [];
        try {
          const latest = await readProvider.getBlockNumber();
          const logs = await readContract.queryFilter(readContract.filters.TurnAdvanced(room.id), latest - 400);
          steps = (logs as EventLog[])
            .map((l) => ({
              turn: Number(l.args.turn),
              position: [Number(l.args.p0), Number(l.args.p1), Number(l.args.p2)],
            }))
            .filter((s) => s.turn > p.turn && s.turn <= room.turn)
            .sort((a, b) => a.turn - b.turn);
        } catch (e) {
          console.warn("Could not read the turn events, showing the final positions", e);
        }
        if (steps.length < room.turn - p.turn) {
          // Logs unavailable (RPC limit): approximate the missing turns instead of jumping to the end.
          const n = room.turn - p.turn;
          steps = Array.from({ length: n }, (_, k) => {
            const known = steps.find((s) => s.turn === p.turn + k + 1);
            if (known) return known;
            const f = (k + 1) / n;
            return {
              turn: p.turn + k + 1,
              position: p.position.map((x, i) => Math.round(x + (room.position[i] - x) * f)),
            };
          });
        }
        steps.forEach((s, i) => {
          timers.current.push(window.setTimeout(() => setShown(s), FIRST_DELAY_MS + i * STEP_MS));
        });
        timers.current.push(
          window.setTimeout(
            () => {
              running.current = false;
              setAnimating(false);
            },
            FIRST_DELAY_MS + (steps.length - 1) * STEP_MS + BOAT_MOVE_MS + SETTLE_MS,
          ),
        );
      })();
      return;
    }
    if (!running.current) setShown({ position: room.position, turn: room.turn });
  }, [room]);

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  const view = animating ? atPositions(room, shown.position, shown.turn) : room;
  return { view, animating };
}