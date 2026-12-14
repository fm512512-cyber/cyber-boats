import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import type { Contract } from "ethers";
import RaceBoard from "../components/RaceBoard";
import Timeline from "../components/Timeline";
import BoatPicker from "../components/BoatPicker";
import BidEvent from "../components/BidEvent";
import RoulettePanel from "../components/RoulettePanel";
import StormEvent from "../components/StormEvent";
import RewardTable from "../components/RewardTable";
import MyAugments from "../components/MyAugments";
import RaceResult, { finalRanking } from "../components/RaceResult";
import EventLog from "../components/EventLog";
import { useEventLog } from "../useEventLog";
import { PHASE_LABELS } from "../types";
import type { RoomData } from "../types";
import { SEATS } from "../boats";
import { HACK_BOOST, HACK_PENALTY, PIRATE_DAMAGE, PIRATE_DAMAGE_ARMORED, STORM_COST, STORM_DAMAGE } from "../events";
import { useReplay } from "../useReplay";
import { errMsg, same } from "../utils";
import { Medal, SeatGlyph } from "../icons";
import { BOATS } from "../boats";

type Props = { contract: Contract; me: string; room: RoomData; gold: number | null; onBack: () => void };

function StepHeader({ title, text }: { title: string; text?: string }) {
  return (
    <div className="mb-3">
      <h3 className="title text-2xl">{title}</h3>
      {text && (
        <p className="text-sm" style={{ color: "var(--text-soft)" }}>
          {text}
        </p>
      )}
    </div>
  );
}

/** Single game page: current step on top (1/3), board + timeline at the bottom (2/3). */
export default function Game({ contract, me, room, gold, onBack }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  const [notice, setNotice] = useState<string | null>(null);
  const [landing, setLanding] = useState<number | null>(null); // event the wheel is landing on
  const [resultClosed, setResultClosed] = useState(false); // end screen dismissed to look at the board
  const prev = useRef<RoomData | null>(null);
  const noticeTimer = useRef<number | undefined>(undefined);
  const landingTimer = useRef<number | undefined>(undefined);
  const turnsBusy = useRef(false);
  const readySince = useRef<number | null>(null);
  const mySeat = room.players.findIndex((p) => same(p, me));
  const { view, animating } = useReplay(room); // the 3 turns of a sequence are replayed one by one
  const log = useEventLog(room, me, animating);

  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 500);
    return () => clearInterval(t);
  }, []);

  // Detect phase transitions: wheel landing, and who moved after an event.
  useEffect(() => {
    const p = prev.current;
    prev.current = room;
    if (!p) return;
    if (p.phase === 7 && (room.phase === 4 || room.phase === 8 || room.phase === 10)) {
      setLanding(room.phase === 4 ? 0 : room.phase === 8 ? 1 : 2);
      window.clearTimeout(landingTimer.current);
      landingTimer.current = window.setTimeout(() => setLanding(null), 4500);
    }
    const who = (s: number) => (same(room.players[s], me) ? "you" : `Player ${s + 1}`);
    const announce = (text: string) => {
      setNotice(text);
      window.clearTimeout(noticeTimer.current);
      noticeTimer.current = window.setTimeout(() => setNotice(null), 12000);
    };
    if ((p.phase === 10 || p.phase === 11) && room.phase === 3) {
      const up = SEATS.find((s) => room.position[s] > p.position[s]);
      const down = SEATS.find((s) => room.position[s] < p.position[s]);
      announce(
        `Hackathon: ${up === undefined ? "nobody" : `${who(up)} gained ${room.position[up] - p.position[up]} m`}` +
          `${down === undefined ? "" : `, ${who(down)} lost ${p.position[down] - room.position[down]} m`}.`,
      );
      return;
    }
    const wasPirates = p.phase === 4 || p.phase === 5;
    const wasStorm = p.phase === 8 || p.phase === 9;
    if ((wasPirates || wasStorm) && room.phase === 3) {
      const victims = SEATS.filter((s) => room.position[s] < p.position[s]);
      announce(
        wasStorm
          ? victims.length === 0
            ? "The ion storm passed: everybody paid to stay."
            : `The ion storm pushed back ${victims.map(who).join(", ")} by ${STORM_DAMAGE} m.`
          : victims.length === 0
            ? "The cyber-pirates found nothing to hack."
            : `${who(victims[0])} got caught by the cyber-pirates and went back ${p.position[victims[0]] - room.position[victims[0]]} m!`,
      );
    }
  }, [room, me]);
  useEffect(
    () => () => {
      window.clearTimeout(noticeTimer.current);
      window.clearTimeout(landingTimer.current);
    },
    [],
  );

  // ONE transaction plays the next 3 turns.
  async function playTurns(auto = false) {
    if (turnsBusy.current) return;
    turnsBusy.current = true;
    setError(null);
    setBusy(true);
    try {
      await (await contract.advanceTurns(room.id)).wait();
    } catch (e) {
      if (!auto) setError(errMsg(e));
    } finally {
      turnsBusy.current = false;
      setBusy(false);
    }
  }

  // Safety net: if nobody starts the next 3 turns, a player does it after a while (seat 1 first).
  useEffect(() => {
    const ready = room.phase === 3 && !animating && mySeat >= 0;
    if (ready) {
      if (readySince.current === null) readySince.current = Date.now();
    } else {
      readySince.current = null;
    }
    if (!ready) return;
    const t = setInterval(() => {
      if (readySince.current !== null && Date.now() - readySince.current >= 20000 + mySeat * 8000) playTurns(true);
    }, 3000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.phase, room.turn, animating, mySeat]);

  const countdown = room.phase === 1 ? Math.max(0, room.startAt - now) : 0;
  const showRoulette = (room.phase === 7 || landing !== null) && !animating;

  return (
    <div className="game-layout w-full">
      <div className="flex items-center gap-2">
        <button className="chip cursor-pointer" onClick={onBack}>
          ← Rooms
        </button>
        <span className="chip">Room #{room.id}</span>
        <span className="chip">{PHASE_LABELS[room.phase]}</span>
        <span className="ml-3 hidden lg:block">
          <RewardTable />
        </span>
        <span className="ml-3 hidden xl:block">
          <MyAugments roomId={room.id} me={me} />
        </span>
      </div>

      <div className="game-panel glass">
        <div className="game-panel-main">
          {view.arrivedCount > 0 && (animating || room.phase !== 6) && (
            <div className="arrival-banner">
              {view.finishOrder.slice(0, view.arrivedCount).map((seat, i) => (
                <span key={seat} className={`arrival-chip ${same(room.players[seat], me) ? "arrival-me" : ""}`}>
                  <Medal n={i} size={18} />
                  {same(room.players[seat], me)
                    ? i === 0
                      ? "YOU WON! You crossed the line first. Keep bidding to shape the rest of the race."
                      : "You finished 2nd!"
                    : `Player ${seat + 1} finished ${i === 0 ? "1st" : "2nd"}`}
                </span>
              ))}
            </div>
          )}
          {(room.phase === 1 || room.phase === 2) && (
            <>
              <StepHeader
                title="Step 1: Choose your boat"
                text="Pick fast! Choose a boat and, if you want, secret augmentations paid in GOLD: everything is sent in one encrypted transaction. Only the boats are revealed, the augmentations stay hidden all game long."
              />
              <BoatPicker contract={contract} me={me} room={room} now={now} gold={gold} />
            </>
          )}

          {animating && (
            <div className="text-center">
              <StepHeader
                title={`Sailing… turn ${view.turn}`}
                text="The 3 turns are played one by one. Nothing to confirm."
              />
            </div>
          )}

          {!animating && room.phase === 3 && (
            <div className="text-center">
              {notice && (
                <p className="mb-2 font-bold" style={{ color: "var(--danger)" }}>
                  {notice}
                </p>
              )}
              <StepHeader
                title={`Race · turns ${room.turn + 1} to ${room.turn + 3}`}
                text="One transaction plays the next 3 turns. They are then shown one by one, 5 seconds apart."
              />
              {mySeat >= 0 && (
                <button className="btn" onClick={() => playTurns()} disabled={busy}>
                  {busy ? "Starting…" : "Play the next 3 turns ►"}
                </button>
              )}
            </div>
          )}

          {showRoulette && <RoulettePanel contract={contract} me={me} room={room} now={now} result={landing} />}

          {!showRoulette && !animating && (room.phase === 4 || room.phase === 5) && (
            <>
              <StepHeader
                title="Event: Cyber-Pirates"
                text={`Everyone secretly bids GOLD. The lowest bidder goes back ${PIRATE_DAMAGE} m (only ${PIRATE_DAMAGE_ARMORED} m for the Firewall). Bids are lost.`}
              />
              <BidEvent kind="pirates" contract={contract} me={me} room={room} gold={gold} now={now} />
            </>
          )}

          {!showRoulette && !animating && (room.phase === 10 || room.phase === 11) && (
            <>
              <StepHeader
                title="Event: Hackathon"
                text={`Everyone bids GOLD in secret. Highest bid: +${HACK_BOOST} m. Middle bid: takes the highest bid. Lowest bid: −${HACK_PENALTY} m.`}
              />
              <BidEvent kind="hackathon" contract={contract} me={me} room={room} gold={gold} now={now} />
            </>
          )}

          {!showRoulette && !animating && (room.phase === 8 || room.phase === 9) && (
            <>
              <StepHeader
                title="Event: Ion Storm"
                text={`Everybody goes back ${STORM_DAMAGE} m, unless you pay ${STORM_COST} GOLD to stay in place. You have 45 seconds to decide.`}
              />
              <StormEvent contract={contract} me={me} room={room} gold={gold} now={now} />
            </>
          )}

          {room.phase === 6 && !animating && (
            <div className="text-center">
              <StepHeader title="▣ Race finished!" text="Your place is saved: 1st +2 GOLD, 2nd nothing, 3rd −1 GOLD on the amount you start your future games with (never below 50)." />
              <div className="flex flex-wrap items-center justify-center gap-4">
                {finalRanking(room).map((seat, i) => (
                  <span key={seat} className="inline-flex items-center gap-2 text-lg">
                    <Medal n={i} /> <SeatGlyph seat={seat} size={20} />{" "}
                    {same(room.players[seat], me) ? "You" : `Player ${seat + 1}`}
                    <span className="text-xs" style={{ color: "var(--text-soft)" }}>
                      {BOATS[room.boatOf[seat]]?.name}
                    </span>
                  </span>
                ))}
              </div>
              <div className="mt-3 flex justify-center gap-3">
                <button className="btn" onClick={onBack}>
                  ← Back to main menu
                </button>
                {resultClosed && (
                  <button className="chip cursor-pointer" onClick={() => setResultClosed(false)}>
                    Show results
                  </button>
                )}
              </div>
            </div>
          )}

          {error && (
            <p className="mt-2 text-center text-sm" style={{ color: "var(--danger)" }}>
              {error}
            </p>
          )}
        </div>
        <EventLog log={log} />
      </div>

      <div className="game-board">
        <RaceBoard room={view} me={me} />
        <Timeline room={room} shownTurn={view.turn} animating={animating} />
        {countdown > 0 && (
          <div className="countdown-overlay">
            <div className="text-xl font-bold" style={{ color: "var(--text-soft)" }}>
              Game starts in…
            </div>
            <motion.div
              key={countdown}
              className="countdown-num"
              initial={{ scale: 1.7, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.35, ease: "easeOut" }}
            >
              {countdown}
            </motion.div>
          </div>
        )}
      </div>

      {room.phase === 6 && !animating && !resultClosed && (
        <RaceResult room={room} me={me} onBack={onBack} onClose={() => setResultClosed(true)} />
      )}
    </div>
  );
}