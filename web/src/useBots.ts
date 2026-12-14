import { useEffect, useRef } from "react";
import type { RoomData } from "./types";
import { botBid, botMood, botPaysStorm, estimateGold, loadState, makeBot, randInt, releaseRoomBots, roomBotKeys, saveState } from "./bots";
import type { Bot } from "./bots";
import { decryptMine, encryptBid, encryptChoices } from "./fhe";
import { readToken } from "./chain";
import { same, withRetry } from "./utils";

/**
 * Plays for the AI players this browser added to the room. Called on every room refresh.
 * Each bot acts once per step after a short random "thinking" delay; a failed action is retried on a later refresh.
 */
export function useBots(room: RoomData | null) {
  const bots = useRef(new Map<string, Bot>());
  const busy = useRef(new Set<string>()); // "<address>:<step>" already scheduled or sent
  const timers = useRef<number[]>([]);

  useEffect(() => {
    if (!room) return;
    const keys = roomBotKeys(room.id);
    if (keys.length === 0) return;
    if (room.phase === 6) {
      releaseRoomBots(room.id);
      return;
    }

    for (const key of keys) {
      let bot = bots.current.get(key);
      if (!bot) {
        bot = makeBot(key);
        bots.current.set(key, bot);
      }
      const b = bot;
      const addr = b.wallet.address;
      const seat = room.players.findIndex((p) => same(p, addr));
      if (seat < 0) continue;
      const bit = (mask: number) => (mask & (1 << seat)) !== 0;

      const run = (step: string, delayMs: number, action: () => Promise<void>) => {
        const tag = `${addr}:${step}`;
        if (busy.current.has(tag)) return;
        busy.current.add(tag);
        timers.current.push(
          window.setTimeout(async () => {
            try {
              await action();
            } catch (e) {
              console.warn(`AI ${seat + 1} could not play (${step}), retrying soon:`, e);
              window.setTimeout(() => busy.current.delete(tag), 5000);
            }
          }, delayMs),
        );
      };

      // Boat: random, no augmentation, encrypted like a human's choice.
      if (room.phase === 1 && !bit(room.pickMask)) {
        const wait = Math.max(0, room.startAt * 1000 - Date.now());
        run("pick", wait + randInt(2000, 8000), async () => {
          const boat = randInt(0, 3);
          await withRetry(async () => {
            const enc = await encryptChoices(addr, boat, 0, "bot");
            await (await b.game.chooseBoat(room.id, enc.boat, enc.augs, enc.proof)).wait();
          }, ["AlreadyChose"]);
        });
      }

      // Events: each bot decides from its own GOLD balance (decrypted for itself only) and its place in the race.
      const isEvent = room.phase === 4 || room.phase === 8 || room.phase === 10;
      if (isEvent && !bit(room.bidMask)) {
        const step = `ev:${room.phase}:${room.turn}`;
        // short "thinking" time so bots don't all answer at the same instant (encryption itself adds a few seconds)
        const delay = room.phase === 8 ? randInt(2000, 6000) : randInt(3000, 10000);
        run(step, delay, async () => {
          const s = loadState(room.id, addr);
          const mood = botMood(s);
          let gold = estimateGold(s);
          try {
            const handle = String(await readToken.confidentialBalanceOf(addr));
            if (!/^0x0+$/.test(handle)) gold = await decryptMine(b.wallet, handle, "bot");
          } catch (e) {
            console.warn(`AI ${seat + 1}: balance not readable, using an estimate`, e);
          }
          const x = { seat, gold, positions: room.position, arrived: room.arrived, boat: room.boatOf[seat], mood };
          const events = [...new Set([...s.events, step])];
          if (room.phase === 8) {
            const pay = botPaysStorm(x);
            await withRetry(async () => {
              await (await b.game.stormChoose(room.id, pay)).wait();
            }, ["AlreadyChose"]);
            saveState(room.id, addr, { ...s, mood, events, toll: s.toll + (pay ? 15 : 0) });
          } else {
            const value = botBid(room.phase === 4 ? "pirates" : "hackathon", x);
            await withRetry(async () => {
              const enc = await encryptBid(addr, value, "bot");
              await (await b.game.placeBid(room.id, enc.handle, enc.proof)).wait();
            }, ["AlreadyBid"]);
            saveState(room.id, addr, { ...s, mood, events, spent: s.spent + value });
          }
        });
      }
    }
  }, [room]);

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
}
