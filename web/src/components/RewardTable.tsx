import { Medal } from "../icons";

/** Small reminder table: permanent GOLD reward for each final place. Edit the values here if the rules change. */
const ROWS = [
  { n: 0, label: "1st", reward: "+2 GOLD", color: "var(--ok)" },
  { n: 1, label: "2nd", reward: "nothing", color: "var(--text-soft)" },
  { n: 2, label: "3rd", reward: "−1 GOLD", color: "var(--danger)" },
];

export default function RewardTable() {
  return (
    <table
      className="text-xs"
      style={{ borderCollapse: "separate", borderSpacing: "10px 0" }}
      title="Permanent GOLD reward: it changes the GOLD you start every future game with (never below 50)."
    >
      <thead>
        <tr style={{ color: "var(--text-soft)" }}>
          <th colSpan={3} className="text-left font-normal">
            Permanent starting GOLD (min 50)
          </th>
        </tr>
      </thead>
      <tbody>
        <tr>
          {ROWS.map((r) => (
            <td key={r.label} className="whitespace-nowrap font-bold" style={{ color: r.color }}>
              <span className="inline-flex items-center gap-1">
                <Medal n={r.n} size={15} /> {r.reward}
              </span>
            </td>
          ))}
        </tr>
      </tbody>
    </table>
  );
}