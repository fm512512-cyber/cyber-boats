import { AUGMENTS, augKey } from "../augments";
import { CONTRACT_ADDRESS } from "../config";
import { AugmentIcon } from "../icons";

/** Chips with MY augmentations (only visible on my screen: the others never see them). */
export default function MyAugments({ roomId, me }: { roomId: number; me: string }) {
  let mask = 0;
  try {
    mask = Number(localStorage.getItem(augKey(CONTRACT_ADDRESS, roomId, me)) ?? 0);
  } catch {
    mask = 0;
  }
  const owned = AUGMENTS.filter((a) => (mask & a.bit) !== 0);
  if (owned.length === 0) return null;
  return (
    <span className="flex items-center gap-2" title="Only you can see your augmentations">
      <span className="text-xs" style={{ color: "var(--text-soft)" }}>
        Your secret augmentations:
      </span>
      {owned.map((a) => (
        <span key={a.id} className="chip" title={a.text}>
          <AugmentIcon id={a.id} size={18} /> {a.name}
        </span>
      ))}
    </span>
  );
}