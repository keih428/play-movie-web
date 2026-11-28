import { buildCommentDuties, getDutyWeekStart, removeFromDuties, type CommentDutyPair } from "@/lib/domain/comment-duty";
import { isNotePlayer } from "@/lib/domain/portal";
import { query, transaction } from "@/lib/server/portal-db";
import { listMembers } from "@/lib/server/portal-member-store";

function previousWeek(weekStart: string): string {
  const date = new Date(`${weekStart}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 7);
  return date.toISOString().slice(0, 10);
}

async function readDuties(teamSlug: string, weekStart: string): Promise<CommentDutyPair[]> {
  const rows = await query<{ commenter_id: string; target_id: string }>(
    "SELECT commenter_id, target_id FROM comment_duties WHERE team_slug = $1 AND week_start = $2",
    [teamSlug, weekStart],
  );
  return rows.map((row) => ({ commenterId: row.commenter_id, targetId: row.target_id }));
}

/**
 * その日が入る週のコメント当番。まだ作っていなければ、いまのプレイヤー(ポジションのある人、休部中を除く)で作って残す。
 * 前の週と同じ相手にはしない。
 * 週の途中で休部中にした人・名簿から外した人は、読むときに輪から抜いてつなぎ直す(2026-11-28 から)。
 */
export async function getWeekDuties(teamSlug: string, today: string): Promise<CommentDutyPair[]> {
  const weekStart = getDutyWeekStart(today);
  const members = await listMembers(teamSlug);
  const existing = await readDuties(teamSlug, weekStart);
  if (existing.length > 0) {
    const playerIds = new Set(members.filter(isNotePlayer).map((member) => member.id));
    const removed = new Set(
      existing.flatMap((pair) => [pair.commenterId, pair.targetId]).filter((id) => !playerIds.has(id)),
    );
    return removed.size > 0 ? removeFromDuties(existing, removed) : existing;
  }

  const players = members.filter(isNotePlayer);
  const previous = await readDuties(teamSlug, previousWeek(weekStart));
  const pairs = buildCommentDuties(
    players.map((member) => member.id),
    previous,
  );
  if (pairs.length === 0) {
    return [];
  }

  await transaction(async (run) => {
    // 同じときに2つ開かれても、印を先に立てた1回だけが組を書き込む。
    const claimed = await run<{ week_start: string }>(
      `INSERT INTO comment_duty_weeks (team_slug, week_start) VALUES ($1, $2)
       ON CONFLICT DO NOTHING RETURNING week_start`,
      [teamSlug, weekStart],
    );
    if (claimed.length === 0) {
      return;
    }
    for (const pair of pairs) {
      await run(
        "INSERT INTO comment_duties (team_slug, week_start, commenter_id, target_id) VALUES ($1, $2, $3, $4)",
        [teamSlug, weekStart, pair.commenterId, pair.targetId],
      );
    }
  });
  return readDuties(teamSlug, weekStart);
}
