import { memo, useEffect, useState } from "react";
import { BOATS } from "../boats";
import { BoatIcon } from "../icons";

// Decorative race shown under the menus: the four boats sail along, with small speech bubbles of what happens
// in a real game. Pure eye candy: no chain reads, one state update every TICK_MS, paused while the tab is hidden.

const TICK_MS = 1600; // keep in sync with the .demo-runner transition in index.css
const FINISH = 100;
const BUBBLES = [
  "Encrypted bid 🔒",
  "Bid sent",
  "+3 GOLD",
  "Pirates!",
  "Ion storm…",
  "Hackathon +80 m",
  "Paid the toll",
  "Secret augment",
  "Full sail!",
];

type Bubble = { lane: number; text: string; key: number };

const step = (lane: number) => 2.5 + Math.random() * 3.5 + (lane === 0 ? 0.4 : 0); // % of the track per tick

function DemoRace() {
  // `round` changes when a new race starts, so the boats reappear at the start instead of sailing backwards.
  const [race, setRace] = useState(() => ({ round: 0, pos: BOATS.map(() => Math.random() * 25) }));
  const [bubble, setBubble] = useState<Bubble | null>(null);

  useEffect(() => {
    let tick = 0;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      tick++;
      setRace((r) =>
        Math.max(...r.pos) >= FINISH
          ? { round: r.round + 1, pos: r.pos.map(() => 0) }
          : { round: r.round, pos: r.pos.map((x, i) => Math.min(FINISH, x + step(i))) },
      );
      if (tick % 2 === 0) {
        setBubble({
          lane: Math.floor(Math.random() * BOATS.length),
          text: BUBBLES[Math.floor(Math.random() * BUBBLES.length)],
          key: tick,
        });
      }
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="demo-race" aria-hidden="true">
      <div className="demo-finish" />
      {BOATS.map((b, lane) => (
        <div key={b.id} className="demo-lane">
          <div key={race.round} className="demo-runner" style={{ transform: `translateX(${race.pos[lane]}%)` }}>
            <span className="demo-boat" style={{ color: b.color }}>
              {bubble?.lane === lane && (
                <span key={bubble.key} className="demo-bubble">
                  {bubble.text}
                </span>
              )}
              <BoatIcon id={b.id} size={30} />
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

export default memo(DemoRace);
