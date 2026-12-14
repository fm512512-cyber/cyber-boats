import { useEffect, useState } from "react";
import type { Contract, Signer } from "ethers";
import { readToken } from "../chain";
import { decryptMine, hasDecryptSession } from "../fhe";
import { usePoll } from "../usePoll";
import { errMsg } from "../utils";
import { Coin, Lock } from "../icons";

type Props = { token: Contract; me: string; onGold: (v: number) => void };

/** Your confidential GOLD balance (ERC-7984), always shown at the bottom. Only you can decrypt it. */
export default function GoldBar({ token, me, onGold }: Props) {
  const [value, setValue] = useState<number | null>(null);
  const [seen, setSeen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The encrypted balance "handle" changes every time your balance changes.
  const { data: handle } = usePoll(
    async () => String(await readToken.confidentialBalanceOf(me)),
    6000,
    [me],
    { background: false },
  );
  const stale = value !== null && handle !== null && seen !== handle;
  const empty = handle !== null && /^0x0+$/.test(handle);

  async function decrypt() {
    if (!handle || busy || empty) return;
    setBusy(true);
    setError(null);
    try {
      const v = await decryptMine(token.runner as unknown as Signer, handle);
      setValue(v);
      setSeen(handle);
      onGold(v);
    } catch (e) {
      console.error("Could not decrypt GOLD balance:", e);
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  // After the first authorization, silent refresh whenever your balance changes.
  useEffect(() => {
    if (stale && hasDecryptSession(me)) decrypt();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handle]);

  return (
    <div className="fixed bottom-5 left-1/2 z-40 -translate-x-1/2 text-center">
      <button
        className="glass cursor-pointer px-7 py-3 text-lg font-bold"
        style={{ borderColor: "var(--gold)", color: "var(--gold)" }}
        onClick={decrypt}
        disabled={busy || !handle || empty}
      >
        {busy ? (
          "Decrypting…"
        ) : value === null ? (
          <span className="inline-flex items-center gap-2">
            <Lock size={18} /> Show my GOLD
          </span>
        ) : (
          <span className="inline-flex items-center gap-2">
            <Coin size={20} /> {value} GOLD{stale ? " …" : ""}
          </span>
        )}
      </button>
      {error && (
        <div className="mt-1 max-w-xs text-xs" style={{ color: "var(--danger)" }}>
          {error}
        </div>
      )}
    </div>
  );
}