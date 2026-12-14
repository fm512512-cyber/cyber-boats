import { useEffect, useRef } from "react";
import type { RoomData } from "./types";
import { botBid, botPaysStorm, botTarget, loadState, makeBot, randInt, releaseRoomBots, roomBotKeys, saveState } from "./bots";
import type { Bot } from "./bots";
import { encryptBid, encryptChoices } from "./fhe";
import { same } from "./utils";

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
              window.setTimeout(() => busy.current.delete(tag), 8000);
            }
          }, delayMs),
        );
      };

      // Boat: random, no augmentation, encrypted like a human's choice.
      if (room.phase === 1 && !bit(room.pickMask)) {
        const wait = Math.max(0, room.startAt * 1000 - Date.now());
        run("pick", wait + randInt(3000, 9000), async () => {
          const enc = await encryptChoices(addr, randInt(0, 3), 0);
          await (await b.game.chooseBoat(room.id, enc.boat, enc.augs, enc.proof)).wait();
        });
      }

      // Events: each bot follows its own secret spending plan (see bots.ts).
      const isEvent = room.phase === 4 || room.phase === 8 || room.phase === 10;
      if (isEvent && !bit(room.bidMask)) {
        const step = `ev:${room.phase}:${room.turn}`;
        run(step, randInt(4000, 12000), async () => {
          const s = loadState(room.id, addr);
          const target = botTarget(s);
          const events = [...new Set([...s.events, step])];
          if (room.phase === 8) {
            const pay = botPaysStorm({ ...s, target });
            await (await b.game.stormChoose(room.id, pay)).wait();
            saveState(room.id, addr, { ...s, target, events, toll: (s.toll ?? 0) + (pay ? 15 : 0) });
          } else {
            const value = botBid({ ...s, target, toll: s.toll ?? 0 }, Math.max(...room.position));
            const enc = await encryptBid(addr, value);
            await (await b.game.placeBid(room.id, enc.handle, enc.proof)).wait();
            saveState(room.id, addr, { ...s, target, events, spent: s.spent + value });
          }
        });
      }
    }
  }, [room]);

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
}
