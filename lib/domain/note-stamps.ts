// ノートとコメントに押すスタンプ(2026-12-30 から。セッターの PL の依頼:お礼や了解の一言でも、
// コメントだと会話に入っている全員の Slack に DM が飛ぶので、通知を増やさずに反応したい)。
// Slack にもサイトの「新着」にも出さない。コメント当番の「コメント済み」にもならない(コメントを減らさないため)。

/**
 * 押せるスタンプ。並びは画面でもこの順。データベースには key だけを残すので、label はあとから変えてよい。
 * やめるときは、ここから消すと押せなくなり、押してあった分も画面に出なくなる。
 * name は、絵文字を読み上げるときの名前。
 */
export const NOTE_STAMPS = [
  { key: "like", label: "👍", name: "いいね", emoji: true },
  { key: "clap", label: "👏", name: "拍手", emoji: true },
  { key: "fire", label: "🔥", name: "応援", emoji: true },
  { key: "thanks", label: "ありがとうございます", name: "ありがとうございます", emoji: false },
  { key: "mindful", label: "意識します", name: "意識します", emoji: false },
  { key: "try", label: "やってみます", name: "やってみます", emoji: false },
  { key: "agree", label: "たしかに", name: "たしかに", emoji: false },
  { key: "learned", label: "なるほど", name: "なるほど", emoji: false },
  { key: "ok", label: "了解です", name: "了解です", emoji: false },
] as const;

export type NoteStampKey = (typeof NOTE_STAMPS)[number]["key"];

export type NoteStamp = {
  noteId: string;
  // コメントに押したものはコメントの ID。ノート全体(本文・リーダーへ・チームへ・写真)に押したものは null。
  commentId: string | null;
  memberId: string;
  memberName: string;
  key: NoteStampKey;
};

export type NoteStampGroup = (typeof NOTE_STAMPS)[number] & {
  count: number;
  mine: boolean;
  memberNames: string[];
};

export function isNoteStampKey(value: unknown): value is NoteStampKey {
  return NOTE_STAMPS.some((stamp) => stamp.key === value);
}

function isSameStamp(left: NoteStamp, right: NoteStamp): boolean {
  return (
    left.noteId === right.noteId &&
    left.commentId === right.commentId &&
    left.memberId === right.memberId &&
    left.key === right.key
  );
}

/** そのスタンプを付いた状態(on)・外れた状態にした一覧。もうその状態なら変えない。 */
export function applyNoteStamp(stamps: NoteStamp[], stamp: NoteStamp, on: boolean): NoteStamp[] {
  const exists = stamps.some((entry) => isSameStamp(entry, stamp));
  if (exists === on) {
    return stamps;
  }
  return on ? [...stamps, stamp] : stamps.filter((entry) => !isSameStamp(entry, stamp));
}

/**
 * 1つの対象(ノート全体か、コメント1件)に付いたスタンプのまとめ。押されたものだけを、決まった順に出す。
 * people は押した人(何種類押しても1回。先に押した順)。stamps は押した順に並んでいること。
 */
export function summarizeNoteStamps(
  stamps: NoteStamp[],
  target: { noteId: string; commentId: string | null },
  currentId: string | null,
): { groups: NoteStampGroup[]; people: string[] } {
  const own = stamps.filter((stamp) => stamp.noteId === target.noteId && stamp.commentId === target.commentId);
  const groups = NOTE_STAMPS.flatMap((definition) => {
    const pressed = own.filter((stamp) => stamp.key === definition.key);
    return pressed.length > 0
      ? [
          {
            ...definition,
            count: pressed.length,
            mine: pressed.some((stamp) => stamp.memberId === currentId),
            memberNames: pressed.map((stamp) => stamp.memberName),
          },
        ]
      : [];
  });
  const people = [...new Map(own.map((stamp) => [stamp.memberId, stamp.memberName])).values()];
  return { groups, people };
}

/** 「15林」「15林 ほか2人」。 */
export function formatStampPeople(people: string[]): string {
  return people.length > 1 ? `${people[0]} ほか${people.length - 1}人` : (people[0] ?? "");
}
