/** Legal / safety notice, shown on the welcome page, in the lobby and in the waiting room. */
export default function Disclaimer({ className = "" }: { className?: string }) {
  return (
    <div className={`notice ${className}`} role="note">
      <p className="font-bold">This project is not audited, endorsed or operated by Zama. Use at your own risk.</p>
      <p className="mt-2">
        Please confirm every transaction that appears in your EVM wallet, so the other players are not kept waiting. You
        may receive many onchain transactions to confirm during a game: we strongly recommend using a clean wallet
        WITHOUT personal funds (a fresh wallet holding Sepolia test ETH only).
      </p>
      <p className="mt-2">The game may still contain a few bugs and slowdowns, which will be fixed later.</p>
    </div>
  );
}