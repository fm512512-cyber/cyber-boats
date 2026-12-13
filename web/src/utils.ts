export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

export const same = (a?: string | null, b?: string | null) =>
  !!a && !!b && a.toLowerCase() === b.toLowerCase();

export function errMsg(e: unknown): string {
  const x = e as { code?: string; shortMessage?: string; message?: string };
  if (x.code === "ACTION_REJECTED") return "Transaction rejected.";
  if (x.code === "INSUFFICIENT_FUNDS") return "Your session wallet is out of Sepolia ETH (gas). Top it up, then retry.";
  return x.shortMessage ?? x.message ?? "Unknown error.";
}

// Neon identity of the 4 seats (the glyph of each seat is drawn in icons.tsx)
export const SEAT_COLORS = ["#2dffa8", "#35d8ff", "#ff4fd8", "#ffc447"];