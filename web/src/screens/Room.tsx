import { useEffect, useState } from "react";
import type { Contract } from "ethers";
import GoldBar from "../components/GoldBar";
import { readContract } from "../chain";
import { preloadFhe } from "../fhe";
import { notOlder, parseRoom } from "../types";
import { usePoll } from "../usePoll";
import { useBots } from "../useBots";
import { same } from "../utils";
import Game from "./Game";
import WaitingRoom from "./WaitingRoom";

type Props = { contract: Contract; token: Contract; me: string; roomId: number; onBack: () => void };

/** Reads the room and shows the waiting room (not full) or the game page (full). */
export default function Room({ contract, token, me, roomId, onBack }: Props) {
  const [gold, setGold] = useState<number | null>(null);

  useEffect(() => {
    preloadFhe(); // load the encryption engine early
  }, []);

  const { data: room, error } = usePoll(
    async () => parseRoom(roomId, await readContract.getRoom(roomId)),
    3000,
    [roomId],
    { accept: notOlder },
  );
  useBots(room); // plays for the AI players this browser added to the room

  if (!room) {
    return (
      <p className="pt-16 text-center" style={{ color: error ? "var(--danger)" : "var(--text-soft)" }}>
        {error ?? "Loading room…"}
      </p>
    );
  }

  const seated = room.players.slice(0, room.playerCount).some((p) => same(p, me));

  return (
    <>
      {room.phase === 0 ? (
        <div className="pb-28 pt-12">
          <WaitingRoom contract={contract} room={room} me={me} onBack={onBack} />
        </div>
      ) : (
        <Game contract={contract} me={me} room={room} gold={gold} onBack={onBack} />
      )}
      {seated && <GoldBar token={token} me={me} onGold={setGold} />}
    </>
  );
}