import { memo } from "react";

// Futuristic ocean, no wave lines: twinkling glints, short current dashes drifting by,
// faint streams of hex code / binary, and a few light streaks. Everything is subtle on purpose.

// Deterministic "random" so the sea is the same on every render.
function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(2026);
const hex = (n: number) => Math.floor(rand() * 16 ** n).toString(16).toUpperCase().padStart(n, "0");
const token = () => {
  const r = rand();
  if (r < 0.3) return `0x${hex(4)}`;
  if (r < 0.5) return hex(4);
  if (r < 0.7) return Math.floor(rand() * 256).toString(2).padStart(8, "0");
  if (r < 0.8) return "ENC";
  if (r < 0.9) return `${(rand() * 99).toFixed(2)}`;
  return "—";
};
const stream = () => Array.from({ length: 34 }, token).join("     ");

const STREAMS = [
  { top: "14%", dur: 130, rev: false, color: "#2dffa8", o: 0.1 },
  { top: "48%", dur: 150, rev: true, color: "#35d8ff", o: 0.09 },
  { top: "81%", dur: 120, rev: false, color: "#2dffa8", o: 0.1 },
].map((s) => ({ ...s, text: stream() }));

// Small glints that light up and fade, like light catching the surface.
const GLINTS = Array.from({ length: 26 }, () => ({
  left: `${(rand() * 100).toFixed(2)}%`,
  top: `${(rand() * 100).toFixed(2)}%`,
  size: 1.5 + rand() * 2.5,
  dur: 2.5 + rand() * 4,
  delay: -rand() * 6,
  cyan: rand() < 0.5,
}));

// Short current dashes drifting slowly to the left (the boats sail to the right).
const CURRENTS = Array.from({ length: 14 }, () => ({
  top: `${(4 + rand() * 92).toFixed(2)}%`,
  w: 14 + rand() * 46,
  dur: 14 + rand() * 18,
  delay: -rand() * 30,
  o: 0.25 + rand() * 0.35,
}));

const STREAKS = [
  { top: "22%", dur: 9, delay: 0, w: 140 },
  { top: "58%", dur: 13, delay: 5, w: 170 },
  { top: "88%", dur: 11, delay: 8, w: 100 },
];

function OceanLines() {
  return (
    <div className="ocean" aria-hidden="true">
      <div className="ocean-caustics" />
      {STREAMS.map((s, i) => (
        <div
          key={i}
          className="ocean-data"
          style={{
            top: s.top,
            color: s.color,
            opacity: s.o,
            animationDuration: `${s.dur}s`,
            animationDirection: s.rev ? "reverse" : "normal",
          }}
        >
          <span>{s.text}</span>
          <span>{s.text}</span>
        </div>
      ))}
      {CURRENTS.map((c, i) => (
        <span
          key={i}
          className="ocean-current"
          style={{ top: c.top, width: c.w, opacity: c.o, animationDuration: `${c.dur}s`, animationDelay: `${c.delay}s` }}
        />
      ))}
      {GLINTS.map((g, i) => (
        <span
          key={i}
          className={`ocean-glint ${g.cyan ? "glint-c" : ""}`}
          style={{
            left: g.left,
            top: g.top,
            width: g.size,
            height: g.size,
            animationDuration: `${g.dur}s`,
            animationDelay: `${g.delay}s`,
          }}
        />
      ))}
      {STREAKS.map((s, i) => (
        <span
          key={i}
          className="ocean-streak"
          style={{ top: s.top, width: s.w, animationDuration: `${s.dur}s`, animationDelay: `${s.delay}s` }}
        />
      ))}
    </div>
  );
}

// Static decoration: rendered once, never re-rendered by the game clock.
export default memo(OceanLines);
