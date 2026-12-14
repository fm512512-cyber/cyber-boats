import { useState } from "react";
import { motion } from "framer-motion";
import type { Contract } from "ethers";
import { usePoll } from "../usePoll";
import { parseRoom, PHASE_LABELS } from "../types";
import type { RoomData } from "../types";
import { errMsg, same } from "../utils";
import { readContract, readToken } from "../chain";
import { CONTRACT_ADDRESS } from "../config";
import { PLAYERS } from "../boats";
import HowToPlay from "../components/HowToPlay";
import Disclaimer from "../components/Disclaimer";
import { Medal } from "../icons";

type Props = { contract: Contract; token: Contract; me: string; onOpen: (id: number) => void };

const HIDDEN_KEY = `pb_hidden_rooms_${CONTRACT_ADDRESS}`;
// Rooms without any activity for this long are considered abandoned and are no longer listed.
// (The contract already frees their players after 10 minutes, so nobody is stuck in them.)
const IDLE_HIDE_S = 60 * 60;

export default function Lobby({ contract, token, me, onOpen }: Props) {
  const [showHelp, setShowHelp] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hidden, setHidden] = useState<number[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? "[]");
    } catch {
      return [];
    }
  });

  const { data: rooms, error: readError } = usePoll(
    async () => {
      const n = Number(await readContract.roomCount());
      if (n === 0) return [] as RoomData[];
      const from = Math.max(1, n - 29); // look at the last 30 rooms
      // one getRoom call per room: ethers sends them together in a single batched request
      const ids = Array.from({ length: n - from + 1 }, (_, i) => from + i);
      const list = await Promise.all(ids.map((rid) => readContract.getRoom(rid)));
      return list.map((r, i) => parseRoom(ids[i], r)).reverse();
    },
    5000,
    [contract],
    { background: false },
  );

  const { data: stats } = usePoll(
    async () => {
      const s = await readContract.getStats(me);
      return { first: Number(s.first), second: Number(s.second), third: Number(s.third), bonus: Number(s.bonus), start: Number(s.startingGold) };
    },
    8000,
    [me],
    { background: false },
  );

  // Finished rooms disappear. Only open rooms and your own unfinished games are listed.
  const visible = rooms
    ?.filter((r) => {
      if (hidden.includes(r.id) || r.phase === 6) return false;
      if (r.updatedAt > 0 && Date.now() / 1000 - r.updatedAt > IDLE_HIDE_S) return false;
      const mine = r.players.slice(0, r.playerCount).some((p) => same(p, me));
      return (r.phase === 0 && r.playerCount < PLAYERS) || mine;
    })
    .slice(0, 12);

  function hide(id: number) {
    const next = [...hidden, id];
    setHidden(next);
    try {
      localStorage.setItem(HIDDEN_KEY, JSON.stringify(next));
    } catch {
      /* private mode */
    }
  }

  // One-time approval: lets the game move your GOLD (bids, storm toll). Valid for 60 days.
  async function ensureOperator() {
    const ok: boolean = await readToken.isOperator(me, CONTRACT_ADDRESS);
    if (!ok) {
      const until = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 60;
      await (await token.setOperator(CONTRACT_ADDRESS, until)).wait();
    }
  }

  async function createRoom() {
    setError(null);
    setBusy("create");
    try {
      await ensureOperator();
      const rc = await (await contract.createRoom()).wait();
      let id: number | null = null;
      for (const log of rc.logs) {
        try {
          const parsed = contract.interface.parseLog(log);
          if (parsed?.name === "RoomCreated") id = Number(parsed.args.roomId);
        } catch {
          /* log from another contract */
        }
      }
      if (id !== null) onOpen(id);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(null);
    }
  }

  async function joinRoom(id: number) {
    setError(null);
    setBusy(`join${id}`);
    try {
      await ensureOperator();
      await (await contract.joinRoom(id)).wait();
      onOpen(id);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto w-full max-w-2xl">
      {showHelp && <HowToPlay onClose={() => setShowHelp(false)} />}
      <div className="mb-6 flex items-center justify-between">
        <h2 className="text-2xl font-bold">Race rooms</h2>
        <div className="flex items-center gap-3">
          <button className="chip cursor-pointer text-base" onClick={() => setShowHelp(true)}>
            ? How to play
          </button>
          <button className="btn" onClick={createRoom} disabled={busy !== null}>
            {busy === "create" ? "Creating…" : "＋ Create room"}
          </button>
        </div>
      </div>

      <p className="mb-4 text-xs" style={{ color: "var(--text-soft)" }}>
        Every game starts with exactly 50 GOLD (a confidential ERC-7984 token) plus your permanent bonus: +2 for each 1st,
        −1 for each 3rd (never below 50). Leftover GOLD does not carry over. You can only be in one room at a time. The
        first time, you also approve the game to use your GOLD (one extra popup).
      </p>

      {stats && (
        <div className="mb-4 flex flex-wrap gap-2">
          <span className="chip">
            <Medal n={0} size={18} /> {stats.first}
          </span>
          <span className="chip">
            <Medal n={1} size={18} /> {stats.second}
          </span>
          <span className="chip">
            <Medal n={2} size={18} /> {stats.third}
          </span>
          <span className="chip">
            You start every game with {stats.start} GOLD (50 + {stats.bonus})
          </span>
        </div>
      )}

      {(error || readError) && (
        <p className="mb-4 text-sm" style={{ color: "var(--danger)" }}>
          {error ?? readError}
        </p>
      )}

      {visible === undefined && <p style={{ color: "var(--text-soft)" }}>Loading rooms…</p>}
      {visible?.length === 0 && (
        <div className="glass p-8 text-center" style={{ color: "var(--text-soft)" }}>
          No open rooms. Create one!
        </div>
      )}

      <div className="flex flex-col gap-3">
        {visible?.map((r, i) => {
          const mine = r.players.slice(0, r.playerCount).some((p) => same(p, me));
          return (
            <motion.div
              key={r.id}
              className="glass flex items-center justify-between p-4"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05 }}
            >
              <div>
                <div className="text-lg font-bold">Room #{r.id}</div>
                <div className="text-sm" style={{ color: "var(--text-soft)" }}>
                  {r.playerCount}/{PLAYERS} players · {PHASE_LABELS[r.phase]}
                </div>
              </div>
              <div className="flex items-center gap-3">
                {mine ? (
                  <button className="btn" onClick={() => onOpen(r.id)}>
                    Resume
                  </button>
                ) : (
                  <button className="btn" onClick={() => joinRoom(r.id)} disabled={busy !== null}>
                    {busy === `join${r.id}` ? "…" : "Join"}
                  </button>
                )}
                <button
                  className="cursor-pointer text-lg"
                  style={{ color: "var(--text-soft)" }}
                  title="Hide this room"
                  onClick={() => hide(r.id)}
                >
                  ✕
                </button>
              </div>
            </motion.div>
          );
        })}
      </div>

      <Disclaimer className="mt-10" />
    </div>
  );
}