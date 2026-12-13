import { useEffect, useRef, useState } from "react";
import type { RoomData } from "./types";
import { BOATS, SEATS } from "./boats";
import { EVENTS } from "./events";
import { same } from "./utils";
import { roomBotAddresses } from "./bots";

export type LogEntry = { id: number; time: number; text: string; tone: "info" | "good" | "bad" | "event" };

const MAX_ENTRIES = 80;
const storeKey = (roomId: number) => `cyboats_log_v1_${roomId}`;

function load(roomId: number): LogEntry[] {
  try {
    return JSON.parse(sessionStorage.getItem(storeKey(roomId)) ?? "[]") as LogEntry[];
  } catch {
    return [];
  }
}

/**
 * In-game event log, built only from the PUBLIC room state (phase, masks, positions).
 * Encrypted values (bids, augmentations, storm payments) are never shown: we only say that someone acted.
 * While the 3 turns are being replayed, changes are held back so the log does not spoil the animation.
 */
export function useEventLog(room: RoomData, me: string, animating: boolean): LogEntry[] {
  const [log, setLog] = useState<LogEntry[]>(() => load(room.id));
  const prev = useRef<RoomData | null>(null);
  const nextId = useRef(log.reduce((m, e) => Math.max(m, e.id), 0) + 1);

  useEffect(() => {
    if (animating) return; // keep `prev` as it was: the diff is applied once the replay is over
    const p = prev.current;
    prev.current = room;
    if (!p || p.id !== room.id) return;

    const bots = roomBotAddresses(room.id);
    const who = (s: number) =>
      same(room.players[s], me) ? "You" : `Player ${s + 1}${bots.includes(room.players[s]?.toLowerCase()) ? " (AI)" : ""}`;
    const bit = (mask: number, s: number) => (mask & (1 << s)) !== 0;
    const out: Omit<LogEntry, "id" | "time">[] = [];
    const add = (text: string, tone: LogEntry["tone"] = "info") => out.push({ text, tone });

    // Boat choice
    if (p.phase === 1 && (room.phase === 1 || room.phase === 2)) {
      const late = p.deadline > 0 && Date.now() / 1000 > p.deadline && room.phase === 2; // forced reveal
      for (const s of SEATS) {
        if (!bit(room.pickMask, s) || bit(p.pickMask, s)) continue;
        add(late ? `${who(s)} did not choose in time: Neon Sail by default` : `${who(s)} locked a secret boat choice`, late ? "bad" : "info");
      }
    }
    if (p.phase === 0 && room.phase === 1) add("Room full: the race is about to start", "event");
    if (p.phase <= 2 && room.phase >= 3 && room.phase !== 6) {
      add(`Boats revealed: ${SEATS.map((s) => `${who(s)} ${BOATS[room.boatOf[s]]?.name ?? "?"}`).join(", ")}`, "event");
    }

    // Turns and arrivals
    if (room.turn > p.turn) add(`Turns ${p.turn + 1} to ${room.turn} played`);
    for (let i = p.arrivedCount; i < room.arrivedCount; i++) {
      const s = room.finishOrder[i];
      add(`${who(s)} crossed the finish line (${i === 0 ? "1st" : "2nd"})!`, "good");
    }

    // Roulette
    if (p.phase === 7 && (room.phase === 4 || room.phase === 8 || room.phase === 10)) {
      const ev = EVENTS[room.phase === 4 ? 0 : room.phase === 8 ? 1 : 2];
      add(`Roulette: ${ev.name}!`, "event");
    }

    // Secret actions during events (only the fact that someone acted is public)
    const family = (ph: number) => (ph === 4 || ph === 5 ? "bid" : ph === 10 || ph === 11 ? "bid2" : ph === 8 || ph === 9 ? "storm" : null);
    const fam = family(room.phase);
    if (fam && fam === family(p.phase)) {
      const late = p.deadline > 0 && Date.now() / 1000 > p.deadline; // round closed after the timeout
      for (const s of SEATS) {
        if (!bit(room.bidMask, s) || bit(p.bidMask, s)) continue;
        if (late && room.phase !== p.phase) add(`${who(s)} did not answer in time`, "bad");
        else add(fam === "storm" ? `${who(s)} made a secret storm choice` : `${who(s)} placed a secret bid`);
      }
    }
    if ((p.phase === 4 || p.phase === 10 || p.phase === 8) && room.phase === p.phase + 1) add("All choices are in: revealing…");

    // Results (from the public positions)
    const back = (s: number) => p.position[s] - room.position[s];
    if ((p.phase === 4 || p.phase === 5) && room.phase === 3) {
      const v = SEATS.find((s) => back(s) > 0);
      if (v === undefined) add("Cyber-Pirates: the lowest bidder had already arrived, no damage");
      else add(`${who(v)} lost the bids: the pirates pushed ${same(room.players[v], me) ? "you" : "them"} back ${back(v)} m`, "bad");
    }
    if ((p.phase === 8 || p.phase === 9) && room.phase === 3) {
      const hit = SEATS.filter((s) => back(s) > 0);
      if (hit.length === 0) add("Ion Storm: everybody paid the toll and stayed in place", "good");
      for (const s of hit) add(`${who(s)} got hit by the storm: −${back(s)} m`, "bad");
      for (const s of SEATS) if (!hit.includes(s) && !room.arrived[s]) add(`${who(s)} paid the toll and stayed in place`);
    }
    if ((p.phase === 10 || p.phase === 11) && room.phase === 3) {
      const up = SEATS.find((s) => back(s) < 0);
      const down = SEATS.find((s) => back(s) > 0);
      if (up !== undefined) add(`Hackathon: ${who(up)} won the top bid: +${-back(up)} m`, "good");
      if (down !== undefined) add(`Hackathon: ${who(down)} had the lowest bid: −${back(down)} m`, "bad");
      add("Hackathon: the middle bidder took the top bid (amount stays secret)");
    }

    if (p.phase !== 6 && room.phase === 6) add("Race finished!", "event");

    if (out.length === 0) return;
    const now = Date.now();
    setLog((l) => {
      const next = [...l, ...out.map((e) => ({ ...e, id: nextId.current++, time: now }))].slice(-MAX_ENTRIES);
      try {
        sessionStorage.setItem(storeKey(room.id), JSON.stringify(next));
      } catch {
        /* storage disabled */
      }
      return next;
    });
  }, [room, me, animating]);

  return log;
}
