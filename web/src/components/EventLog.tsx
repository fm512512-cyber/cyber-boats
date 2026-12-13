import { useEffect, useRef } from "react";
import type { LogEntry } from "../useEventLog";

const COLORS: Record<LogEntry["tone"], string> = {
  info: "var(--text-soft)",
  good: "var(--neon-g)",
  bad: "var(--danger)",
  event: "var(--gold)",
};

const hhmm = (t: number) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });

/** Small scrolling box with what happened in the room (newest at the bottom). */
export default function EventLog({ log }: { log: LogEntry[] }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [log.length]);

  return (
    <aside className="event-log">
      <div className="event-log-title">Event log</div>
      <div className="event-log-list">
        {log.length === 0 && <div className="event-log-empty">Events of the race will appear here.</div>}
        {log.map((e) => (
          <div key={e.id} className="event-log-row">
            <span className="event-log-time">{hhmm(e.time)}</span>
            <span style={{ color: COLORS[e.tone] }}>{e.text}</span>
          </div>
        ))}
        <div ref={end} />
      </div>
    </aside>
  );
}
