// Light, futuristic ocean: luminous lines flowing slowly, faint streams of hex code / binary drifting by,
// and a few short light streaks. No grid. Everything is subtle on purpose.

// Waves: the pattern repeats every 600 units, so the loop (translate by half the width) is seamless.
const wave = (y: number, amp: number) => {
  let d = `M0 ${y}`;
  for (let i = 0; i < 4; i++) d += ` c150 ${-amp} 450 ${amp} 600 0`;
  return d;
};

// Deterministic "random" so the data streams are the same on every render.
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
  { top: "9%", dur: 120, rev: false, color: "#2dffa8", o: 0.16 },
  { top: "27%", dur: 150, rev: true, color: "#35d8ff", o: 0.13 },
  { top: "47%", dur: 105, rev: false, color: "#2dffa8", o: 0.12 },
  { top: "66%", dur: 140, rev: true, color: "#35d8ff", o: 0.15 },
  { top: "86%", dur: 125, rev: false, color: "#2dffa8", o: 0.12 },
].map((s) => ({ ...s, text: stream() }));

const STREAKS = [
  { top: "18%", dur: 9, delay: 0, w: 140 },
  { top: "38%", dur: 13, delay: 4, w: 90 },
  { top: "57%", dur: 11, delay: 7, w: 170 },
  { top: "76%", dur: 15, delay: 2, w: 110 },
];

export default function OceanLines() {
  const lines = [
    { y: 22, amp: 22, cls: "ocean-a", w: 1.6, o: 0.55 },
    { y: 46, amp: -30, cls: "ocean-b", w: 1.2, o: 0.4 },
    { y: 66, amp: 26, cls: "ocean-c", w: 2, o: 0.65 },
    { y: 84, amp: -18, cls: "ocean-d", w: 1, o: 0.3 },
  ];
  return (
    <div className="ocean" aria-hidden="true">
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
      {lines.map((l, i) => (
        <svg key={i} className={`ocean-line ${l.cls}`} viewBox="0 0 2400 100" preserveAspectRatio="none">
          <defs>
            <linearGradient id={`og${i}`} x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor="#2dffa8" stopOpacity="0" />
              <stop offset="0.25" stopColor="#2dffa8" />
              <stop offset="0.6" stopColor="#35d8ff" />
              <stop offset="1" stopColor="#35d8ff" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={wave(l.y, l.amp)} fill="none" stroke={`url(#og${i})`} strokeWidth={l.w} strokeOpacity={l.o} vectorEffect="non-scaling-stroke" />
        </svg>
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