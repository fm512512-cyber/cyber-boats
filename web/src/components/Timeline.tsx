import { memo } from "react";
import type { RoomData } from "../types";

type Status = "done" | "active" | "todo";
const EVENT_PHASES = [4, 5, 7, 8, 9, 10, 11]; // pirates, roulette, storm, hackathon

/**
 * 1) Choose boats / augmentations   2) Turn, Turn, Turn   3) Random event   4) Finish
 * After every event the game goes back to the 3 turns of step 2.
 */
function Timeline({ room, shownTurn, animating }: { room: RoomData; shownTurn: number; animating: boolean }) {
  const finished = room.phase === 6 && !animating;
  const eventActive = !animating && EVENT_PHASES.includes(room.phase);
  const racing = room.phase >= 3;
  // dots already played in the current cycle of 3 turns
  const doneDots =
    finished || eventActive || (animating && shownTurn > 0 && shownTurn % 3 === 0) ? 3 : shownTurn % 3;

  const dot = (i: number): Status =>
    !racing ? "todo" : i <= doneDots ? "done" : i === doneDots + 1 && !finished && !eventActive ? "active" : "todo";

  const nodes: { kind: "step" | "turn"; label: string; status: Status }[] = [
    { kind: "step", label: "Choose boats / augmentations", status: racing ? "done" : room.phase >= 1 ? "active" : "todo" },
    { kind: "turn", label: "Turn", status: dot(1) },
    { kind: "turn", label: "Turn", status: dot(2) },
    { kind: "turn", label: "Turn", status: dot(3) },
    { kind: "step", label: "Random event", status: eventActive ? "active" : "todo" },
    { kind: "step", label: "▣ Finish", status: finished ? "done" : "todo" },
  ];

  return (
    <div className="timeline glass">
      {nodes.map((n, i) => (
        <div key={i} className={`tl-node tl-${n.status} tl-${n.kind}`}>
          <span className="tl-dot" />
          <span className="tl-label">{n.label}</span>
        </div>
      ))}
    </div>
  );
}

export default memo(Timeline);
