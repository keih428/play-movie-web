import { formatSpikeEfficiency, type SpikeEfficiencyRow } from "@/lib/domain/spike-efficiency-stats";

type SpikeEfficiencyTableProps = {
  rows: SpikeEfficiencyRow[];
  nameOf: (id: string) => string;
  // まだ打っていない人(いちばん下に「—」で出す)。
  waiting?: string[];
};

/** スパイク効果率の表。月の順位と、メニューごとの結果の両方で使う(2026-12-27 から)。 */
export function SpikeEfficiencyTable({ rows, nameOf, waiting = [] }: SpikeEfficiencyTableProps) {
  return (
    <div className="tp-card tp-scroll">
      <table className="tp-roster tp-stat-table">
        <thead>
          <tr>
            <th>順位</th>
            <th>選手</th>
            <th>打数</th>
            <th>決定</th>
            <th>ミス</th>
            <th>効果率</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.memberId}
              className={row.rank === null ? "tp-spike-out" : row.rank === 1 ? "tp-spike-top" : undefined}
            >
              <td className="tp-num">{row.rank ?? "対象外"}</td>
              <td>
                <span className="tp-nowrap">{nameOf(row.memberId)}</span>
              </td>
              <td className="tp-num">{row.attempts}</td>
              <td className="tp-num">{row.kill}</td>
              <td className="tp-num">{row.miss}</td>
              <td className="tp-num tp-nowrap">{formatSpikeEfficiency(row)}</td>
            </tr>
          ))}
          {waiting.map((id) => (
            <tr key={id} className="tp-stat-empty">
              <td className="tp-num">—</td>
              <td>
                <span className="tp-nowrap">{nameOf(id)}</span>
              </td>
              <td className="tp-num">0</td>
              <td className="tp-num">—</td>
              <td className="tp-num">—</td>
              <td className="tp-num">—</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
