/** Legal / safety notice, shown on the welcome page, in the lobby and in the waiting room. */
export default function Disclaimer({ className = "" }: { className?: string }) {
  return (
    <div className={`notice ${className}`} role="note">
      <p className="font-bold">This project is not audited, endorsed or operated by Zama. Use at your own risk.</p>
      <p className="mt-2">
        No wallet extension is used: a session wallet is created and stored in this browser only. It is meant for
        Sepolia test ETH and in-game GOLD: never send real funds to it. Clearing your browser data creates a new
        wallet (and a new player).
      </p>
      <p className="mt-2">The game may still contain a few bugs and slowdowns, which will be fixed later.</p>
    </div>
  );
}