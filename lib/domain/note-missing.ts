import { addDaysToDate } from "@/lib/domain/notes";

/** 数える日数。昨日までの7日間(2026-11-28、けーいちの依頼で「直近1週間だけ」に)。 */
export const NOTE_MISSING_DAYS = 7;

export type NoteMissingMember = {
  memberId: string;
  name: string;
  // まだ書いていない練習日(古い順)
  dates: string[];
};

export type NoteMissingSummary = {
  // 数える範囲('YYYY-MM-DD'。to は昨日)
  from: string;
  to: string;
  // 数えた練習日(古い順)
  dates: string[];
  // 出席した人・日の数と、そのうち書いた数(記入率)
  expected: number;
  written: number;
  missing: NoteMissingMember[];
};

/** 数える範囲の最初の日(今日の7日前)。 */
export function getNoteMissingFrom(today: string): string {
  return addDaysToDate(today, -NOTE_MISSING_DAYS);
}

/**
 * 練習に出席したのに、まだノートを書いていない人を、直近1週間(昨日までの7日間)でまとめる(2026-11-28 から。けーいちの依頼)。
 * 記入率が低いので、バレーノートの上に名前を出して、書き忘れに気付けるようにする。
 * - 出席した = 練習日に「欠席」の連絡を出していない(遅刻・早退は出席に数える)
 * - 書いた = 本文のあるノートがある(コメントだけ付いた空のノートは書いていない。isNoteWritten)
 * - 今日の練習は、終わってから書くので数えない
 * - 月〜日で区切らないのは、月曜に空にならないようにするため
 */
export function listMissingNotes(input: {
  today: string;
  practiceDates: string[];
  // ノートを書く人(プレイヤー)。並べる順のまま出す
  members: { id: string; name: string }[];
  absentKeys: Set<string>;
  writtenKeys: Set<string>;
}): NoteMissingSummary {
  const from = getNoteMissingFrom(input.today);
  const to = addDaysToDate(input.today, -1);
  const dates = [...new Set(input.practiceDates)].filter((date) => date >= from && date <= to).sort();

  let expected = 0;
  let written = 0;
  const missing: NoteMissingMember[] = [];
  for (const member of input.members) {
    const missingDates: string[] = [];
    for (const date of dates) {
      const key = noteKey(member.id, date);
      if (input.absentKeys.has(key)) {
        continue;
      }
      expected += 1;
      if (input.writtenKeys.has(key)) {
        written += 1;
      } else {
        missingDates.push(date);
      }
    }
    if (missingDates.length > 0) {
      missing.push({ memberId: member.id, name: member.name, dates: missingDates });
    }
  }
  return { from, to, dates, expected, written, missing };
}

/** 部員と練習日の組を、Set で引くための文字列にする。 */
export function noteKey(memberId: string, date: string): string {
  return `${memberId}|${date}`;
}

/** 記入率(%、四捨五入)。数える日がなければ null。 */
export function noteWrittenRate(summary: Pick<NoteMissingSummary, "expected" | "written">): number | null {
  return summary.expected > 0 ? Math.round((summary.written / summary.expected) * 100) : null;
}
