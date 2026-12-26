import type { DrillGrade } from "@/lib/domain/drill-stats";
import type { MemberPosition } from "@/lib/domain/portal";
import { frontSpotOf } from "@/lib/domain/spike-stats";

// ---------- スパイク効果率の集計(2026-12-27 から。ミドルPL の依頼) ----------
// ABパスから、1回にサイドは10本、ミドルは18本打つ。スパイク効果率 =(決定 − ミス)÷ 打数
// 拾われた球は0点だが、打数に入れる。ブロックで落とされた球はミス。リバウンドは数えず、続けて最後の結果だけを数える。
// 前からのスパイク(kind = 'spike'。セッター別・レベル別のチーム戦)の「ミス」には拾われた球も入っていて、
// 効果率を出せない。混ざらないよう種類を分け、どちらもメニューを作るときに選べるようにした。

export const SPIKE_EFFICIENCY_RESULTS = ["kill", "dug", "miss"] as const;
export type SpikeEfficiencyResult = (typeof SPIKE_EFFICIENCY_RESULTS)[number];

export const SPIKE_EFFICIENCY_RESULT_LABELS: Record<SpikeEfficiencyResult, string> = {
  kill: "決定",
  dug: "拾われた",
  miss: "ミス",
};

/** drill_stat_counts に入れるときの記号(DataVolley の評価に合わせる)。 */
export const SPIKE_EFFICIENCY_GRADES: Record<SpikeEfficiencyResult, DrillGrade> = { kill: "#", dug: "-", miss: "=" };

/** 月の順位に載る打数(月20本以上。ほかの集計にそろえた。サイドもミドルも2回分から載る)。 */
export const SPIKE_EFFICIENCY_MIN_ATTEMPTS = 20;

export type SpikeEfficiencyTally = Record<SpikeEfficiencyResult, number>;

export type SpikeEfficiencyCount = SpikeEfficiencyTally & {
  memberId: string;
};

export function emptySpikeEfficiencyTally(): SpikeEfficiencyTally {
  return { kill: 0, dug: 0, miss: 0 };
}

export function isSpikeEfficiencyResult(value: unknown): value is SpikeEfficiencyResult {
  return SPIKE_EFFICIENCY_RESULTS.includes(value as SpikeEfficiencyResult);
}

/** 2つの数を足す(0より下にはしない)。 */
export function addSpikeEfficiencyTally(base: SpikeEfficiencyTally, change: SpikeEfficiencyTally): SpikeEfficiencyTally {
  const next = emptySpikeEfficiencyTally();
  for (const result of SPIKE_EFFICIENCY_RESULTS) {
    next[result] = Math.max(base[result] + change[result], 0);
  }
  return next;
}

/** 打数(拾われた球も入れる)。 */
export function spikeEfficiencyAttempts(tally: SpikeEfficiencyTally): number {
  return tally.kill + tally.dug + tally.miss;
}

/** スパイク効果率(%)。打数が0なら null。 */
export function spikeEfficiency(tally: SpikeEfficiencyTally): number | null {
  const attempts = spikeEfficiencyAttempts(tally);
  return attempts === 0 ? null : ((tally.kill - tally.miss) * 100) / attempts;
}

export function formatSpikeEfficiency(tally: SpikeEfficiencyTally): string {
  const value = spikeEfficiency(tally);
  return value === null ? "—" : `${value.toFixed(1)}%`;
}

/** 1回に打つ本数:ミドルは18本、ほかは10本。 */
export function spikeSetSize(position: MemberPosition | null): number {
  return position === "MB" ? 18 : 10;
}

/** ちょうど打ち終わりの本数か(2回目・3回目も)。数える人の目安で、これより多くても数えられる。 */
export function isSpikeSetDone(position: MemberPosition | null, attempts: number): boolean {
  return attempts > 0 && attempts % spikeSetSize(position) === 0;
}

/** 最初に選ぶ打つ人:OH・OP・MB。ほかの人は手で足せる。 */
export function isDefaultSpiker(position: MemberPosition | null): boolean {
  return frontSpotOf(position) !== null;
}

export type SpikeEfficiencyRow = SpikeEfficiencyCount & {
  attempts: number;
  // 規定の打数に届いていれば順位(同じ効果率は同じ順位)、届かなければ null(対象外)。
  rank: number | null;
};

/** スパイク効果率の順位。効果率の高い順で、規定の打数に届かない人は下に「対象外」。 */
export function rankSpikeEfficiency(
  counts: SpikeEfficiencyCount[],
  minAttempts = SPIKE_EFFICIENCY_MIN_ATTEMPTS,
): SpikeEfficiencyRow[] {
  const byMember = new Map<string, SpikeEfficiencyRow>();
  for (const entry of counts) {
    const tally = addSpikeEfficiencyTally(byMember.get(entry.memberId) ?? emptySpikeEfficiencyTally(), entry);
    byMember.set(entry.memberId, {
      memberId: entry.memberId,
      ...tally,
      attempts: spikeEfficiencyAttempts(tally),
      rank: null,
    });
  }
  // 割り算をせずに比べる(小数のずれで同じ順位が分かれないように)。
  const compare = (a: SpikeEfficiencyRow, b: SpikeEfficiencyRow) =>
    (b.kill - b.miss) * a.attempts - (a.kill - a.miss) * b.attempts;
  const rows = [...byMember.values()].filter((row) => row.attempts > 0);
  const qualified = (row: SpikeEfficiencyRow) => row.attempts >= minAttempts;
  rows.sort((a, b) => Number(qualified(b)) - Number(qualified(a)) || compare(a, b) || b.attempts - a.attempts);
  let previous: SpikeEfficiencyRow | null = null;
  rows.forEach((row, index) => {
    if (!qualified(row)) {
      return;
    }
    row.rank = previous && compare(previous, row) === 0 ? previous.rank : index + 1;
    previous = row;
  });
  return rows;
}
