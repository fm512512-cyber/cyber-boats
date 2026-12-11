import { useEffect } from "react";
import { motion } from "framer-motion";
import { AUGMENTS } from "../augments";
import { BOATS, TRACK_LENGTH } from "../boats";
import { AugmentIcon, BoatIcon, EventIcon, Medal } from "../icons";
import { HACK_BOOST, HACK_PENALTY, PIRATE_DAMAGE, PIRATE_DAMAGE_ARMORED, STORM_COST, STORM_DAMAGE } from "../events";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-5">
      <h3 className="text-lg font-bold uppercase tracking-wider" style={{ color: "var(--neon-c)", fontFamily: "var(--font-hud)" }}>
        {title}
      </h3>
      <div className="mt-1 text-sm" style={{ color: "var(--text)" }}>
        {children}
      </div>
    </section>
  );
}

const Row = ({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) => (
  <li className="flex items-center gap-3">
    <span className="flex w-14 shrink-0 justify-center">{icon}</span>
    <span>{children}</span>
  </li>
);

/** "How to play" pop-up. All the numbers come from the game constants, so they are always up to date. */
export default function HowToPlay({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} onClick={onClose}>
      <motion.div
        className="glass modal"
        initial={{ y: 30, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <h2 className="title text-3xl">HOW TO PLAY</h2>
          <button className="chip cursor-pointer" onClick={onClose}>
            ✕ Close
          </button>
        </div>
        <p className="mt-2 text-sm" style={{ color: "var(--text-soft)" }}>
          3 players race their boats over {TRACK_LENGTH} m. The race ends when 2 boats have arrived. Everything that
          matters (bids, GOLD, boat choices, augmentations) is encrypted onchain with Zama FHE: nobody can peek.
        </p>

        <Section title="1. Join a room">
          Create or join a room. When 3 players are in, a 10-second countdown starts. You get your starting GOLD:{" "}
          <b>50 + your permanent bonus</b>. Old GOLD never carries over.
        </Section>

        <Section title="2. Choose your boat (and secret augmentations)">
          Pick a boat, then optionally buy secret augmentations with GOLD, and confirm: it is a{" "}
          <b>single encrypted transaction</b>. Several players can take the same boat. When everybody has confirmed,
          only the boats are revealed. Augmentations stay hidden all game long. If you do not confirm in time, you get
          the first boat and no augmentation.
          <ul className="mt-3 grid gap-2">
            {BOATS.map((b) => (
              <Row key={b.id} icon={<BoatIcon id={b.id} size={22} />}>
                <b>{b.name}</b>: {b.perk}
              </Row>
            ))}
          </ul>
          <ul className="mt-3 grid gap-2">
            {AUGMENTS.map((a) => (
              <Row key={a.id} icon={<AugmentIcon id={a.id} size={24} />}>
                <b>{a.name}</b> ({a.cost} GOLD): {a.text}
              </Row>
            ))}
          </ul>
        </Section>

        <Section title="3. Race: 3 turns at a time">
          One player starts a sequence of <b>3 turns</b> with a single transaction. The turns are then played one by
          one on screen, about 5 seconds apart, without any further confirmation.
        </Section>

        <Section title="4. Random event after every 3 turns">
          A wheel picks an event with a random number generated onchain and verified (Zama protocol).
          <ul className="mt-3 grid gap-2">
            <Row icon={<EventIcon id={0} size={30} />}>
              <b>Cyber-Pirates</b>: everybody bids GOLD in secret. The lowest bidder goes back {PIRATE_DAMAGE} m (only{" "}
              {PIRATE_DAMAGE_ARMORED} m for the Firewall). Bids are lost.
            </Row>
            <Row icon={<EventIcon id={1} size={30} />}>
              <b>Ion Storm</b>: everybody goes back {STORM_DAMAGE} m, unless you pay {STORM_COST} GOLD to stay in place.
            </Row>
            <Row icon={<EventIcon id={2} size={30} />}>
              <b>Hackathon</b>: everybody bids GOLD in secret. Highest bid: +{HACK_BOOST} m. Middle bid: takes the
              highest bid. Lowest bid: −{HACK_PENALTY} m.
            </Row>
          </ul>
        </Section>

        <Section title="5. Permanent rewards">
          <span className="inline-flex flex-wrap items-center gap-x-5 gap-y-1">
            <span className="inline-flex items-center gap-2">
              <Medal n={0} size={18} /> 1st: +2 starting GOLD
            </span>
            <span className="inline-flex items-center gap-2">
              <Medal n={1} size={18} /> 2nd: nothing
            </span>
            <span className="inline-flex items-center gap-2">
              <Medal n={2} size={18} /> 3rd: −1 (you never start below 50)
            </span>
          </span>
        </Section>

        <Section title="What is secret?">
          Your GOLD balance, your bids, your boat choice until everybody has chosen, and your augmentations. Only the
          results are revealed (boats, the lowest bidder, the ranking of a hackathon) and each reveal is verified onchain.
        </Section>
      </motion.div>
    </motion.div>
  );
}