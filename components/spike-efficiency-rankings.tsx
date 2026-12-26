import Link from "next/link";
import { SpikeEfficiencyTable } from "@/components/spike-efficiency-table";
import {
  SPIKE_EFFICIENCY_MIN_ATTEMPTS,
  rankSpikeEfficiency,
  type SpikeEfficiencyCount,
} from "@/lib/domain/spike-efficiency-stats";

type SpikeEfficiencyRankingsProps = {
  // 切り替えのリンクの元(?tab=spike&form=efficiency)。
  basePath: string;
  month: string;
  counts: SpikeEfficiencyCount[];
  members: { id: string; displayName: string }[];
};

function shiftMonth(month: string, delta: number): string {
  const [year, value] = month.split("-").map(Number);
  return new Date(Date.UTC(year, value - 1 + delta, 1)).toISOString().slice(0, 7);
}

/**
 * スパイク効果率の月の順位(2026-12-27 から)。効果率の高い順。
 * AB の通しに C の選手が入ることもあるので、枠では分けず、全員で1つの表にする。
 */
export function SpikeEfficiencyRankings({ basePath, month, counts, members }: SpikeEfficiencyRankingsProps) {
  const nameOf = (id: string) => members.find((member) => member.id === id)?.displayName ?? "(名簿にいない人)";
  const hrefFor = (nextMonth: string) => `${basePath}&month=${nextMonth}#spike`;
  const [year, monthNumber] = month.split("-").map(Number);
  const rows = rankSpikeEfficiency(counts);

  return (
    <>
      <div className="tp-actions">
        <nav className="tp-seg" aria-label="月">
          <Link href={hrefFor(shiftMonth(month, -1))} scroll={false}>
            ←
          </Link>
          <span aria-current="true">
            {year}年{monthNumber}月
          </span>
          <Link href={hrefFor(shiftMonth(month, 1))} scroll={false}>
            →
          </Link>
        </nav>
      </div>
      <p className="tp-small tp-muted">
        スパイク効果率 =(決定 − ミス)÷ 打数。打数には拾われた球も入ります。規定の打数は月{SPIKE_EFFICIENCY_MIN_ATTEMPTS}
        本以上です。
      </p>
      {rows.length === 0 ? (
        <p className="tp-muted">この月のスパイク効果率の記録はありません。</p>
      ) : (
        <SpikeEfficiencyTable rows={rows} nameOf={nameOf} />
      )}
    </>
  );
}
