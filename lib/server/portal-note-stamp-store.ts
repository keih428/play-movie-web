import { randomUUID } from "node:crypto";
import { isNoteStampKey, type NoteStamp, type NoteStampKey } from "@/lib/domain/note-stamps";
import { query } from "@/lib/server/portal-db";
import { MEMBER_DISPLAY_NAME_SQL } from "@/lib/server/portal-member-store";

/**
 * ノート(とそのコメント)に付いたスタンプを、押した順にまとめて読む。
 * コメントと同じく、名簿から外れた人の分も名前つきで残す。
 */
export async function listNoteStamps(noteIds: string[]): Promise<NoteStamp[]> {
  if (noteIds.length === 0) {
    return [];
  }
  const rows = await query<{
    note_id: string;
    comment_id: string | null;
    member_id: string;
    member_name: string;
    stamp: string;
  }>(
    `SELECT s.note_id, s.comment_id, s.member_id, ${MEMBER_DISPLAY_NAME_SQL} AS member_name, s.stamp
     FROM note_stamps s JOIN members m ON m.id = s.member_id
     WHERE s.note_id = ANY($1::text[])
     ORDER BY s.created_at, s.id`,
    [noteIds],
  );
  // やめた種類のスタンプは出さない。
  return rows.flatMap((row) =>
    isNoteStampKey(row.stamp)
      ? [
          {
            noteId: row.note_id,
            commentId: row.comment_id,
            memberId: row.member_id,
            memberName: row.member_name,
            key: row.stamp,
          },
        ]
      : [],
  );
}

/** そのコメントが、そのノートに付いたものか。 */
export async function isCommentOnNote(commentId: string, noteId: string): Promise<boolean> {
  const rows = await query("SELECT 1 FROM note_comments WHERE id = $1 AND note_id = $2", [commentId, noteId]);
  return rows.length > 0;
}

// 押す直前にノートやコメントが消えたときに、Postgres が返す番号(外部キーの違反)。
const FOREIGN_KEY_VIOLATION = "23503";

/**
 * スタンプを付いた状態(on)・外れた状態にする。同じものを2回送っても結果は変わらない。
 * 押す直前にノートやコメントが消えていたら false。
 */
export async function setNoteStamp(input: {
  noteId: string;
  commentId: string | null;
  memberId: string;
  key: NoteStampKey;
  on: boolean;
}): Promise<boolean> {
  const { noteId, commentId, memberId, key, on } = input;
  if (!on) {
    await query(
      `DELETE FROM note_stamps
       WHERE note_id = $1 AND comment_id IS NOT DISTINCT FROM $2::text AND member_id = $3 AND stamp = $4`,
      [noteId, commentId, memberId, key],
    );
    return true;
  }
  try {
    // 重なりを防ぐ決まりが2つある(ノート用・コメント用)ので、どちらに当たってもよいように列は指定しない。
    await query(
      `INSERT INTO note_stamps (id, note_id, comment_id, member_id, stamp) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT DO NOTHING`,
      [randomUUID(), noteId, commentId, memberId, key],
    );
    return true;
  } catch (error) {
    if ((error as { code?: string }).code === FOREIGN_KEY_VIOLATION) {
      return false;
    }
    throw error;
  }
}
