import { useEffect, useRef, useState } from "react";
import { errMsg } from "./utils";

type Options<T> = {
  /** Return false to ignore a result older than the one shown (load-balanced RPC nodes can lag behind). */
  accept?: (prev: T, next: T) => boolean;
  /** Keep polling while the tab is hidden (needed when this browser plays for AI players). Default true. */
  background?: boolean;
};

/** Relit une donnée de la blockchain toutes les `ms` millisecondes (jamais deux lectures en même temps). */
export function usePoll<T>(fn: () => Promise<T>, ms: number, deps: unknown[], opts: Options<T> = {}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const last = useRef<T | null>(null);

  useEffect(() => {
    let alive = true;
    let inFlight = false;
    last.current = null;
    const run = async () => {
      if (inFlight) return;
      if (optsRef.current.background === false && document.visibilityState === "hidden") return;
      inFlight = true;
      try {
        const d = await fnRef.current();
        if (!alive) return;
        const accept = optsRef.current.accept;
        if (last.current !== null && accept && !accept(last.current, d)) return; // stale answer: keep the newer one
        last.current = d;
        setData(d);
        setError(null);
      } catch (e) {
        if (alive) setError(errMsg(e));
      } finally {
        inFlight = false;
      }
    };
    run();
    const t = setInterval(run, ms);
    const onVisible = () => {
      if (document.visibilityState === "visible") run();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", run);
    return () => {
      alive = false;
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", run);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { data, error };
}
