import Link from "next/link";
import { notFound } from "next/navigation";
import { MilestoneCard } from "@/components/milestone-card";
import { NoteCard } from "@/components/note-card";
import { getDutyWeekStart } from "@/lib/domain/comment-duty";
import { formatMilestoneMonth, getUpcomingMilestoneMonth, milestoneKey, monthOf } from "@/lib/domain/milestones";
import { PracticeDayForm } from "@/components/practice-day-form";
import {
  NOTE_FEEDS,
  NOTE_FEED_LABELS,
  addDaysToDate,
  formatNoteDate,
  isNoteWritten,
  type NoteFeed,
} from "@/lib/domain/notes";
import { listMissingNotesByWeek, noteKey, noteWrittenRate, type NoteMissingWeek } from "@/lib/domain/note-missing";
import { canExportNotes, canModerateNotes, getMemberGroup, isPortalTeam } from "@/lib/domain/portal";
import { buildTeamMilestonesPath, buildTeamNotesPath } from "@/lib/domain/team";
import {
  getUnreadCounts,
  listComments,
  listNotes,
  listPracticeDayOverrides,
} from "@/lib/server/portal-note-store";
import { listReports } from "@/lib/server/portal-attendance-store";
import { getPracticeSchedule } from "@/lib/server/portal-calendar";
import { getWeekDuties } from "@/lib/server/portal-comment-duty-store";
import { listMembers } from "@/lib/server/portal-member-store";
import { getMilestone, mapTeamMilestones } from "@/lib/server/portal-milestone-store";
import { requireMember } from "@/lib/server/portal-session";
import { getTodayInJapan } from "@/lib/server/portal-training-store";

type PageProps = {
  params: Promise<{
    teamSlug: string;
  }>;
  searchParams: Promise<{
    feed?: string;
  }>;
};

export const dynamic = "force-dynamic";

const FEED_LIMIT = 60;

/** バレーノート:みんなのノートを読む。上に、自分がまだ書いていない練習日を出す。 */
export default async function TeamNotesPage({ params, searchParams }: PageProps) {
  const { teamSlug } = await params;
  if (!isPortalTeam(teamSlug)) {
    notFound();
  }

  const basePath = buildTeamNotesPath(teamSlug);
  const current = await requireMember(teamSlug, basePath);
  const today = getTodayInJapan();
  const canWrite = Boolean(current.position);

  // 開いたときは自分のまとまり(OH と OP は同じ「サイド」)。スタッフは全員から。
  const { feed: requestedFeed } = await searchParams;
  const ownFeed: NoteFeed = getMemberGroup(current.position) ?? "all";
  const feed = NOTE_FEEDS.includes(requestedFeed as NoteFeed) ? (requestedFeed as NoteFeed) : ownFeed;

  // まだ書いていない人の一覧は先週の月曜から数える(下の missingWeeks)。
  const missingFrom = addDaysToDate(getDutyWeekStart(today), -7);
  const [notes, overrides, schedule, unreadCounts, recentOwnNotes, weekNotes, weekReports] = await Promise.all([
    listNotes(teamSlug, {
      group: feed === "all" || feed === "team" ? undefined : feed,
      teamOnly: feed === "team",
      limit: FEED_LIMIT,
    }),
    listPracticeDayOverrides(teamSlug),
    getPracticeSchedule(teamSlug, missingFrom, today),
    getUnreadCounts(current.id),
    canWrite ? listNotes(teamSlug, { memberId: current.id, from: addDaysToDate(today, -7) }) : [],
    listNotes(teamSlug, { from: missingFrom, limit: 2000 }),
    listReports(teamSlug, { from: missingFrom, to: today }),
  ]);
  const unreadTotal = Object.values(unreadCounts).reduce((total, count) => total + count, 0);
  // 一覧の中でコメントを開けるように、並べるノートのコメントをまとめて読む。
  // 名前の横に出すマイルストーンも、ノートの月ごとにまとめて読む。
  const month = monthOf(today);
  const upcomingMonth = canWrite ? getUpcomingMilestoneMonth(today) : null;
  const [comments, milestones, myMilestone, nextMilestone] = await Promise.all([
    listComments(notes.map((note) => note.id)),
    mapTeamMilestones(teamSlug, notes.map((note) => monthOf(note.practiceDate))),
    getMilestone(current.id, month),
    upcomingMonth ? getMilestone(current.id, upcomingMonth) : null,
  ]);

  // コメント当番(けーいちの決定、2026-10-21):今週、自分が受け持つ人と、その人の今週のノート。
  const weekStart = getDutyWeekStart(today);
  const [duties, members] = await Promise.all([getWeekDuties(teamSlug, today), listMembers(teamSlug)]);
  const nameOf = (memberId: string) => members.find((member) => member.id === memberId)?.displayName ?? "—";
  const myDuty = duties.find((pair) => pair.commenterId === current.id) ?? null;
  const myCommenter = duties.find((pair) => pair.targetId === current.id) ?? null;
  const dutyNotes = myDuty ? await listNotes(teamSlug, { memberId: myDuty.targetId, from: weekStart }) : [];
  const dutyComments = await listComments(dutyNotes.map((note) => note.id));
  const commentedNoteIds = new Set(
    dutyComments.filter((comment) => comment.memberId === current.id).map((comment) => comment.noteId),
  );

  // 練習に出たのにまだ書いていない人を、週ごとに全員に見せる(けーいちの依頼、2026-11-28。記入率が低いため)。
  const missingWeeks = listMissingNotesByWeek({
    today,
    practiceDates: schedule.dates,
    members: members.filter((member) => member.position).map((member) => ({ id: member.id, name: member.displayName })),
    absentKeys: new Set(
      weekReports.filter((report) => report.kind === "absent").map((report) => noteKey(report.memberId, report.practiceDate)),
    ),
    writtenKeys: new Set(
      weekNotes.filter(isNoteWritten).map((note) => noteKey(note.memberId, note.practiceDate)),
    ),
  });

  // まだ書いていない練習日は、今日の練習と、その前の直近1回の練習だけ(新しい順)。
  // 欠席した日がずっと残り続けないように、それより前の日は出さない(けーいちの決定、2026-10-20)。
  const writtenDates = new Set(recentOwnNotes.filter(isNoteWritten).map((note) => note.practiceDate));
  const practiceDates = [...schedule.dates].sort();
  const latestPast = practiceDates.filter((date) => date < today).pop();
  const missingDates = canWrite
    ? [practiceDates.includes(today) ? today : null, latestPast ?? null].filter(
        (date): date is string => date !== null && !writtenDates.has(date),
      )
    : [];

  return (
    <>
      <header className="tp-hero">
        <span className="tp-eyebrow">練習のたびに、気付いたことを残す</span>
        <h1>バレーノート</h1>
        <div className="tp-actions">
          {canWrite ? (
            <Link className="tp-button tp-ghost" href={`${basePath}/mine`}>
              自分のノート
              {unreadTotal > 0 ? <span className="tp-unread">新着 {unreadTotal}</span> : null}
            </Link>
          ) : null}
          {canExportNotes(current) ? (
            <Link className="tp-button tp-ghost" href={`${basePath}/print`}>
              月ごとにまとめる(PDF)
            </Link>
          ) : null}
        </div>
      </header>

      {missingWeeks.length > 0 ? (
        // ふだんは畳んで、1行(人数と記入率)だけ見せる(けーいちの依頼、2026-11-28)。
        <details className="tp-section tp-note-missing">
          <summary>
            <span className="tp-note-missing-head">
              <span className="tp-note-missing-title">まだノートを書いていない人</span>
              <span className="tp-small tp-muted">{describeMissingWeek(missingWeeks[0], today)}</span>
            </span>
          </summary>
          <p className="tp-small tp-muted">練習に出た日(欠席の連絡がない日)のノートが、まだの人。書くと消えます。</p>
          {missingWeeks.map((week) => {
            const rate = noteWrittenRate(week);
            const isThisWeek = week.weekStart === getDutyWeekStart(today);
            return (
              <div key={week.weekStart} className="tp-note-missing-week">
                <h3>
                  {isThisWeek
                    ? `今週 ${formatNoteDate(week.weekStart)}〜(昨日まで)`
                    : `先週 ${formatNoteDate(week.weekStart)}〜${formatNoteDate(week.weekEnd)}`}
                  {rate !== null ? (
                    <span className="tp-small tp-muted">
                      記入率 {rate}%({week.written}/{week.expected})
                    </span>
                  ) : null}
                </h3>
                {week.missing.length > 0 ? (
                  <ul className="tp-note-missing-list">
                    {week.missing.map((entry) => (
                      <li key={entry.memberId}>
                        {entry.memberId === current.id ? (
                          <Link href={`${basePath}/write?date=${entry.dates[0]}`}>{entry.name}(自分)</Link>
                        ) : (
                          <Link href={`${basePath}/member?id=${entry.memberId}`}>{entry.name}</Link>
                        )}
                        <span className="tp-small tp-muted">{entry.dates.map(formatNoteDate).join("・")}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="tp-small tp-muted">全員書いています。</p>
                )}
              </div>
            );
          })}
        </details>
      ) : null}

      {canWrite ? (
        <section className="tp-section tp-milestones">
          <MilestoneCard
            teamSlug={teamSlug}
            month={month}
            monthLabel={formatMilestoneMonth(month)}
            startOpen={!upcomingMonth}
            body={myMilestone?.body ?? null}
            canEdit
            historyHref={buildTeamMilestonesPath(teamSlug)}
          />
          {upcomingMonth ? (
            <MilestoneCard
              teamSlug={teamSlug}
              upcoming
              month={upcomingMonth}
              monthLabel={formatMilestoneMonth(upcomingMonth, month)}
              body={nextMilestone?.body ?? null}
              canEdit
            />
          ) : null}
        </section>
      ) : null}

      {missingDates.length > 0 ? (
        <section className="tp-section">
          <h2>まだ書いていない練習日</h2>
          <div className="tp-actions">
            {missingDates.map((date, index) => (
              <Link
                key={date}
                className={index === 0 ? "tp-button" : "tp-button tp-ghost"}
                href={`${basePath}/write?date=${date}`}
              >
                {date === today ? "今日" : formatNoteDate(date)}のノートを書く
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {myDuty ? (
        <section className="tp-section">
          <div className="tp-card tp-duty">
            <span className="tp-eyebrow">今週のコメント当番({formatNoteDate(weekStart)}〜)</span>
            <p>
              あなたは <b>{nameOf(myDuty.targetId)}</b> さんの担当です。ノートが書かれたら Slack で知らせます。
            </p>
            {dutyNotes.length > 0 ? (
              <ul className="tp-duty-list">
                {dutyNotes.map((note) => (
                  <li key={note.id}>
                    <Link href={`${basePath}/${note.id}`}>{formatNoteDate(note.practiceDate)}のノート</Link>
                    {commentedNoteIds.has(note.id) ? (
                      <span className="tp-small tp-muted">コメント済み</span>
                    ) : (
                      <span className="tp-unread">まだコメントしていません</span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="tp-small tp-muted">今週はまだノートが書かれていません。</p>
            )}
            {myCommenter ? (
              <p className="tp-small tp-muted">あなたのノートの当番は {nameOf(myCommenter.commenterId)} さんです。</p>
            ) : null}
          </div>
        </section>
      ) : null}

      <div className="tp-bar" role="region" aria-label="まとまりの切り替え">
        <nav className="tp-seg tp-days" aria-label="まとまり">
          {NOTE_FEEDS.map((entry) => (
            <Link
              key={entry}
              href={`${basePath}?feed=${entry}`}
              aria-current={entry === feed ? "true" : undefined}
            >
              {NOTE_FEED_LABELS[entry]}
            </Link>
          ))}
        </nav>
      </div>

      {/* 部員を選んで、その人のノートを練習日ごとに見る(まだ書いていない日にもコメントできる。2026-10-26 から) */}
      <form className="tp-inputs tp-member-pick" method="get" action={`${basePath}/member`}>
        <div className="tp-field">
          <label htmlFor="note-member">部員のノートを見る</label>
          <select id="note-member" name="id" defaultValue="">
            <option value="" disabled>
              部員を選ぶ
            </option>
            {members
              .filter((member) => member.position && member.id !== current.id)
              .map((member) => (
                <option key={member.id} value={member.id}>
                  {member.displayName}({member.position})
                </option>
              ))}
          </select>
        </div>
        <div className="tp-field">
          <span>&nbsp;</span>
          <button className="tp-button tp-ghost" type="submit">
            開く
          </button>
        </div>
      </form>

      <section className="tp-section">
        {feed === "team" ? (
          <p className="tp-small tp-muted">
            ノートの「チームへ」の欄に書かれた、チーム全体への振り返り(全員分、新しい順)。
          </p>
        ) : null}
        {notes.length === 0 ? (
          <p className="tp-small tp-muted">
            {feed === "team" ? "まだ「チームへ」は書かれていません。" : "まだノートがありません。"}
          </p>
        ) : (
          notes.map((note) => (
            <NoteCard
              key={note.id}
              note={note}
              comments={comments.filter((comment) => comment.noteId === note.id)}
              isMine={note.memberId === current.id}
              canDelete={canModerateNotes(current)}
              isDutyTarget={note.memberId === myDuty?.targetId}
              teamSlug={teamSlug}
              unread={unreadCounts[note.id]}
              milestone={milestones[milestoneKey(note.memberId, monthOf(note.practiceDate))] ?? null}
            />
          ))
        )}
        {notes.length === FEED_LIMIT ? (
          <p className="tp-small tp-muted">新しいものから {FEED_LIMIT} 件までを出しています。</p>
        ) : null}
      </section>

      {canModerateNotes(current) ? (
        <footer className="tp-footer">
          {duties.length > 0 ? (
            <details>
              <summary>今週のコメント当番の組み合わせ(システム担当だけ)</summary>
              <ul className="tp-duty-list">
                {duties.map((pair) => (
                  <li key={pair.commenterId}>
                    {nameOf(pair.commenterId)} → {nameOf(pair.targetId)}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          {schedule.source === "calendar" ? (
            <p>練習日は、部の Google カレンダーから取っています(「オフ」以外の予定がある日)。</p>
          ) : (
            <details>
              <summary>練習日を変える(システム担当だけ)</summary>
              <PracticeDayForm overrides={overrides} teamSlug={teamSlug} />
            </details>
          )}
        </footer>
      ) : null}
    </>
  );
}

/** 畳んだときに見せる1行。いちばん新しい週の人数と記入率。 */
function describeMissingWeek(week: NoteMissingWeek, today: string): string {
  const label = week.weekStart === getDutyWeekStart(today) ? "今週" : "先週";
  const rate = noteWrittenRate(week);
  const count = week.missing.length > 0 ? `${week.missing.length}人` : "全員書いた";
  return rate !== null ? `${label} ${count}・記入率 ${rate}%` : `${label} ${count}`;
}
