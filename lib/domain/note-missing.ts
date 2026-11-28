import { getDutyWeekStart } from "@/lib/domain/comment-duty";
import { addDaysToDate } from "@/lib/domain/notes";

export type NoteMissingMember = {
  memberId: string;
  name: string;
  // まだ書いていない練習日(古い順)
  dates: string[];
};

export type NoteMissingWeek = {
  // 月曜と日曜('YYYY-MM-DD')
  weekStart: string;
  weekEnd: string;
  // 数えた練習日(古い順。今週は昨日まで)
  dates: string[];
  // 出席した人・日の数と、そのうち書いた数(記入率)
  expected: number;
  written: number;
  missing: NoteMissingMember[];
};

/**
 * 練習に出席したのに、まだノートを書いていない人を、週ごと(月〜日)にまとめる(2026-11-28 から。けーいちの依頼)。
 * 記入率が低いので、バレーノートの上に名前を出して、書き忘れに気付けるようにする。
 * - 出席した = 練習日に「欠席」の連絡を出していない(遅刻・早退は出席に数える)
 * - 書いた = 本文のあるノートがある(コメントだけ付いた空のノートは書いていない。isNoteWritten)
 * - 今日の練習は、終わってから書くので数えない。今週は昨日まで、先週は月〜日の全部
 * - 週は月曜から日曜(コメント当番と同じ)。今週に数える日がなければ、先週だけ返す
 */
export function listMissingNotesByWeek(input: {
  today: string;
  practiceDates: string[];
  // ノートを書く人(プレイヤー)。並べる順のまま出す
  members: { id: string; name: string }[];
  absentKeys: Set<string>;
  writtenKeys: Set<string>;
}): NoteMissingWeek[] {
  const thisWeekStart = getDutyWeekStart(input.today);
  const lastWeekStart = addDaysToDate(thisWeekStart, -7);
  const weeks = [
    { weekStart: thisWeekStart, weekEnd: addDaysToDate(thisWeekStart, 6) },
    { weekStart: lastWeekStart, weekEnd: addDaysToDate(lastWeekStart, 6) },
  ];

  return weeks
    .map(({ weekStart, weekEnd }) => {
      const dates = [...new Set(input.practiceDates)]
        .filter((date) => date >= weekStart && date <= weekEnd && date < input.today)
        .sort();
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
      return { weekStart, weekEnd, dates, expected, written, missing };
    })
    .filter((week) => week.dates.length > 0);
}

/** 部員と練習日の組を、Set で引くための文字列にする。 */
export function noteKey(memberId: string, date: string): string {
  return `${memberId}|${date}`;
}

/** 記入率(%、四捨五入)。数える日がなければ null。 */
export function noteWrittenRate(week: Pick<NoteMissingWeek, "expected" | "written">): number | null {
  return week.expected > 0 ? Math.round((week.written / week.expected) * 100) : null;
}
