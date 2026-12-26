import {
  SPIKE_EFFICIENCY_GRADES,
  SPIKE_EFFICIENCY_RESULTS,
  emptySpikeEfficiencyTally,
  spikeEfficiencyAttempts,
  type SpikeEfficiencyCount,
  type SpikeEfficiencyResult,
} from "@/lib/domain/spike-efficiency-stats";
import { query } from "@/lib/server/portal-db";

// スパイク効果率の集計(2026-12-27 から)。メニュー(drill_stat_drills の kind = 'spike_efficiency')ごとに、部員ごとの
// 決定(#)・拾われた(-)・ミス(=)の本数を、サーブと同じ drill_stat_counts(skill = 'spike_efficiency')に持つ。
// 打つ人(共有)も、サーブと同じ serve_setup の列を使う(portal-serve-stat-store.ts の getServeSetup / saveServeSetup)。

type GradeRow = { member_id: string; grade: string; count: number };

function toCounts(rows: GradeRow[]): SpikeEfficiencyCount[] {
  const byMember = new Map<string, SpikeEfficiencyCount>();
  for (const row of rows) {
    const result = SPIKE_EFFICIENCY_RESULTS.find((entry) => SPIKE_EFFICIENCY_GRADES[entry] === row.grade);
    if (!result) {
      continue;
    }
    const entry = byMember.get(row.member_id) ?? { memberId: row.member_id, ...emptySpikeEfficiencyTally() };
    entry[result] += Number(row.count);
    byMember.set(row.member_id, entry);
  }
  return [...byMember.values()].filter((entry) => spikeEfficiencyAttempts(entry) > 0);
}

export async function listSpikeEfficiencyCounts(drillId: string): Promise<SpikeEfficiencyCount[]> {
  const rows = await query<GradeRow>(
    "SELECT member_id, grade, count FROM drill_stat_counts WHERE drill_id = $1 AND skill = 'spike_efficiency' AND count > 0",
    [drillId],
  );
  return toCounts(rows);
}

/** 1本数える(delta: -1 なら取り消す。0より下にはしない)。変えたあとのその人の数を返す。 */
export async function addSpikeEfficiencyCount(input: {
  drillId: string;
  memberId: string;
  result: SpikeEfficiencyResult;
  delta: 1 | -1;
}): Promise<SpikeEfficiencyCount> {
  await query(
    `INSERT INTO drill_stat_counts (drill_id, member_id, skill, grade, count)
     VALUES ($1, $2, 'spike_efficiency', $3, GREATEST($4, 0))
     ON CONFLICT (drill_id, member_id, skill, grade) DO UPDATE SET
       count = GREATEST(drill_stat_counts.count + $4, 0), updated_at = now()`,
    [input.drillId, input.memberId, SPIKE_EFFICIENCY_GRADES[input.result], input.delta],
  );
  const rows = await query<GradeRow>(
    "SELECT member_id, grade, count FROM drill_stat_counts WHERE drill_id = $1 AND member_id = $2 AND skill = 'spike_efficiency'",
    [input.drillId, input.memberId],
  );
  return toCounts(rows)[0] ?? { memberId: input.memberId, ...emptySpikeEfficiencyTally() };
}

/** その期間(from〜to、'YYYY-MM-DD')の、全部のスパイク効果率のメニューの合計(部員ごと)。 */
export async function sumSpikeEfficiencyCounts(teamSlug: string, from: string, to: string): Promise<SpikeEfficiencyCount[]> {
  const rows = await query<GradeRow>(
    `SELECT c.member_id, c.grade, sum(c.count)::int AS count
     FROM drill_stat_counts c JOIN drill_stat_drills d ON d.id = c.drill_id
     WHERE d.team_slug = $1 AND d.kind = 'spike_efficiency' AND c.skill = 'spike_efficiency'
       AND d.practice_date >= $2 AND d.practice_date <= $3
     GROUP BY c.member_id, c.grade`,
    [teamSlug, from, to],
  );
  return toCounts(rows);
}
