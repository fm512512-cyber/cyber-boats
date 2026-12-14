import { SEAT_COLORS } from "./utils";

// Hand-drawn neon line icons (SVG). Colors come from `currentColor`, the glow from the .neon-svg class.
type P = { size?: number; className?: string };
const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinejoin: "round", strokeLinecap: "round" } as const;
const soft = { fill: "currentColor", fillOpacity: 0.14 } as const;

export const BOAT_COLORS = ["#35d8ff", "#8fb4ff", "#ffc447", "#ff4fd8"];

/** The 4 boats: Neon Sail, Firewall, Hash Trader, Pulse Cannon. */
export function BoatIcon({ id, size = 48, className = "" }: P & { id: number }) {
  let body;
  switch (id) {
    case 0: // Neon Sail: light hull, two sails
      body = (
        <>
          <path d="M8 33 H64 L55 42 H17 Z" {...stroke} {...soft} />
          <path d="M36 33 V5" {...stroke} />
          <path d="M36 8 L58 31 H36 Z" {...stroke} {...soft} />
          <path d="M33 12 L14 31 H33 Z" {...stroke} />
          <path d="M22 46 H50" {...stroke} strokeOpacity={0.45} />
        </>
      );
      break;
    case 1: // Firewall: heavy hull, shield
      body = (
        <>
          <path d="M5 31 H67 L59 42 H13 Z" {...stroke} {...soft} />
          <path d="M20 31 V22 H52 V31" {...stroke} {...soft} />
          <path d="M36 2 L45 5.5 V11 C45 15.5 41 18 36 20 C31 18 27 15.5 27 11 V5.5 Z" {...stroke} />
          <path d="M26 36 H46" {...stroke} strokeOpacity={0.6} />
        </>
      );
      break;
    case 2: // Hash Trader: hull carrying data cubes
      body = (
        <>
          <path d="M6 33 H66 L58 42 H14 Z" {...stroke} {...soft} />
          <path d="M11 22 H24 V33 H11 Z M29 15 H43 V33 H29 Z M48 22 H61 V33 H48 Z" {...stroke} {...soft} />
          <path d="M29 24 H43 M16 27 H19 M53 27 H56" {...stroke} strokeOpacity={0.6} />
        </>
      );
      break;
    default: // Pulse Cannon: turret + energy arcs
      body = (
        <>
          <path d="M5 33 H55 L47 42 H13 Z" {...stroke} {...soft} />
          <path d="M16 33 L21 23 H39 L43 33" {...stroke} {...soft} />
          <path d="M39 27 H56" {...stroke} strokeWidth={3} />
          <path d="M60 20 Q65 27 60 34" {...stroke} />
          <path d="M65 16 Q72 27 65 38" {...stroke} strokeOpacity={0.55} />
        </>
      );
  }
  return (
    <svg
      viewBox="0 0 72 48"
      width={size * 1.5}
      height={size}
      className={`neon-svg ${className}`}
      style={{ color: BOAT_COLORS[id] ?? "#2dffa8" }}
      aria-hidden="true"
    >
      {body}
    </svg>
  );
}

/** One glyph per seat: hexagon, triangle, diamond. */
export function SeatGlyph({ seat, size = 26, className = "" }: P & { seat: number }) {
  const shapes = [
    "M16 3 L27 9.5 V22.5 L16 29 L5 22.5 V9.5 Z",
    "M16 4 L29 27 H3 Z",
    "M16 3 L29 16 L16 29 L3 16 Z",
    "M16 3 A13 13 0 1 1 15.9 3 Z",
  ];
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} className={`neon-svg ${className}`} style={{ color: SEAT_COLORS[seat] }} aria-hidden="true">
      <path d={shapes[seat] ?? shapes[0]} {...stroke} {...soft} />
      <circle cx="16" cy="16.5" r="2.2" fill="currentColor" />
    </svg>
  );
}

/** Random events: cyber-pirates (skull), ion storm (bolt in a cloud), hackathon (terminal chip). */
export function EventIcon({ id, size = 40, className = "" }: P & { id: number }) {
  const colors = ["#ff4b6e", "#35d8ff", "#2dffa8"];
  let body;
  if (id === 0) {
    body = (
      <>
        <path d="M24 5 C14 5 9 12 9 20 C9 25 12 28 15 30 V38 H33 V30 C36 28 39 25 39 20 C39 12 34 5 24 5 Z" {...stroke} {...soft} />
        <path d="M16 20 L21 23 L16 26 Z M32 20 L27 23 L32 26 Z" fill="currentColor" />
        <path d="M20 38 V33 M24 38 V33 M28 38 V33" {...stroke} />
        <path d="M6 42 L42 44 M6 44 L42 42" {...stroke} strokeOpacity={0.55} />
      </>
    );
  } else if (id === 1) {
    body = (
      <>
        <path d="M13 29 C7 29 5 23 9 20 C9 13 19 10 23 16 C29 11 39 16 36 24 C42 25 41 31 35 31 H25" {...stroke} {...soft} />
        <path d="M26 24 L18 37 H25 L21 46 L33 31 H26 Z" {...stroke} {...soft} />
      </>
    );
  } else {
    body = (
      <>
        <rect x="9" y="9" width="30" height="30" rx="3" {...stroke} {...soft} />
        <path d="M15 20 L21 24 L15 28 M24 29 H32" {...stroke} />
        <path d="M15 5 V9 M24 5 V9 M33 5 V9 M15 39 V43 M24 39 V43 M33 39 V43 M5 16 H9 M5 24 H9 M5 32 H9 M39 16 H43 M39 24 H43 M39 32 H43" {...stroke} strokeOpacity={0.6} />
      </>
    );
  }
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={`neon-svg ${className}`} style={{ color: colors[id] ?? "#2dffa8" }} aria-hidden="true">
      {body}
    </svg>
  );
}

/** Augmentations: Lucky Hash (die), Data Thief (dagger), Failsafe (lifebuoy). */
export function AugmentIcon({ id, size = 24, className = "" }: P & { id: number }) {
  const colors = ["#2dffa8", "#ff4fd8", "#35d8ff"];
  let body;
  if (id === 0) {
    body = (
      <>
        <rect x="5" y="5" width="22" height="22" rx="4" {...stroke} {...soft} />
        <circle cx="11" cy="11" r="1.6" fill="currentColor" />
        <circle cx="21" cy="11" r="1.6" fill="currentColor" />
        <circle cx="16" cy="16" r="1.6" fill="currentColor" />
        <circle cx="11" cy="21" r="1.6" fill="currentColor" />
        <circle cx="21" cy="21" r="1.6" fill="currentColor" />
      </>
    );
  } else if (id === 1) {
    body = (
      <>
        <path d="M16 2 L21 19 H11 Z" {...stroke} {...soft} />
        <path d="M8 19 H24 M16 19 V30" {...stroke} />
      </>
    );
  } else {
    body = (
      <>
        <circle cx="16" cy="16" r="12" {...stroke} {...soft} />
        <circle cx="16" cy="16" r="5" {...stroke} />
        <path d="M16 4 V11 M16 21 V28 M4 16 H11 M21 16 H28" {...stroke} strokeOpacity={0.7} />
      </>
    );
  }
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} className={`neon-svg ${className}`} style={{ color: colors[id] ?? "#2dffa8" }} aria-hidden="true">
      {body}
    </svg>
  );
}

/** Round badge for final places. */
export function Medal({ n, size = 22 }: { n: number; size?: number }) {
  const colors = ["#ffd24a", "#cfe6ff", "#ff9a5c"];
  return (
    <span
      className="inline-flex items-center justify-center font-bold"
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        border: `1.6px solid ${colors[n]}`,
        color: colors[n],
        fontSize: size * 0.55,
        boxShadow: `0 0 8px ${colors[n]}88, inset 0 0 6px ${colors[n]}44`,
      }}
    >
      {n + 1}
    </span>
  );
}

/** Classic gold coin: gradient disc, raised rim, a few reeded edge marks and a shine. */
export function Coin({ size = 18 }: { size?: number }) {
  const ticks = Array.from({ length: 16 }, (_, i) => (i * 360) / 16);
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" style={{ filter: "drop-shadow(0 0 3px rgba(255,196,71,0.7))" }}>
      <defs>
        <radialGradient id="coin-face" cx="38%" cy="32%" r="75%">
          <stop offset="0" stopColor="#fff4c2" />
          <stop offset="0.45" stopColor="#ffc447" />
          <stop offset="1" stopColor="#b8650f" />
        </radialGradient>
        <linearGradient id="coin-rim" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffe08a" />
          <stop offset="1" stopColor="#9a5208" />
        </linearGradient>
      </defs>
      <circle cx="12" cy="12" r="10.5" fill="url(#coin-rim)" />
      {ticks.map((d) => (
        <rect key={d} x="11.6" y="1.6" width="0.8" height="1.6" fill="#8a4a07" opacity="0.55" transform={`rotate(${d} 12 12)`} />
      ))}
      <circle cx="12" cy="12" r="8.2" fill="url(#coin-face)" stroke="#a85c0b" strokeWidth="0.7" />
      <circle cx="12" cy="12" r="6.3" fill="none" stroke="#c97a14" strokeWidth="0.6" opacity="0.8" />
      <path d="M12 8.2 L13.1 10.6 L15.7 10.9 L13.8 12.7 L14.3 15.3 L12 14 L9.7 15.3 L10.2 12.7 L8.3 10.9 L10.9 10.6 Z" fill="#d68a1a" opacity="0.9" />
      <ellipse cx="9.2" cy="8.4" rx="2.6" ry="1.3" fill="#fffbe6" opacity="0.55" transform="rotate(-35 9.2 8.4)" />
    </svg>
  );
}

export function Lock({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className="neon-svg" style={{ color: "currentColor" }} aria-hidden="true">
      <rect x="5" y="11" width="14" height="9" rx="2" {...stroke} {...soft} />
      <path d="M8 11 V8 A4 4 0 0 1 16 8 V11" {...stroke} />
    </svg>
  );
}

/** Cyber-boats mark: hexagon with a wave. */
export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} className="neon-svg" style={{ color: "#2dffa8" }} aria-hidden="true">
      <path d="M20 3 L35 11.5 V28.5 L20 37 L5 28.5 V11.5 Z" {...stroke} {...soft} />
      <path d="M9 22 q3.7 -6 7.5 0 t7.5 0 t7.5 0" {...stroke} stroke="#35d8ff" />
      <path d="M20 9 V19 M20 9 L27 17 H20" {...stroke} />
    </svg>
  );
}