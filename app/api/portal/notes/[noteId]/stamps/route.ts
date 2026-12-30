import { NextRequest, NextResponse } from "next/server";
import { isNoteStampKey } from "@/lib/domain/note-stamps";
import { isNoteWritten } from "@/lib/domain/notes";
import { isPortalTeam } from "@/lib/domain/portal";
import { getNote } from "@/lib/server/portal-note-store";
import { isCommentOnNote, setNoteStamp } from "@/lib/server/portal-note-stamp-store";
import { getCurrentMember } from "@/lib/server/portal-session";

type RouteContext = {
  params: Promise<{
    noteId: string;
  }>;
};

// ノート(commentId なし)かコメントに、自分のスタンプを付ける(on: true)・外す(on: false)。
// 押せるのは、コメントと同じくログインした全員。切り替えではなく「どの状態にするか」を受けるので、
// 電波が悪くて2回届いても結果は変わらない。Slack には知らせない(2026-12-30。そのための機能)。
export async function PUT(request: NextRequest, context: RouteContext) {
  const teamSlug = request.nextUrl.searchParams.get("team") ?? "";
  const current = isPortalTeam(teamSlug) ? await getCurrentMember(teamSlug) : null;
  if (!current) {
    return NextResponse.json({ error: "ログインが必要です。" }, { status: 401 });
  }

  const payload = (await request.json().catch(() => null)) as {
    commentId?: unknown;
    stamp?: unknown;
    on?: unknown;
  } | null;
  const commentId = payload?.commentId ?? null;
  if (
    !payload ||
    !isNoteStampKey(payload.stamp) ||
    typeof payload.on !== "boolean" ||
    (commentId !== null && typeof commentId !== "string")
  ) {
    return NextResponse.json({ error: "スタンプを付けられませんでした。画面を読み込み直してください。" }, { status: 400 });
  }

  const { noteId } = await context.params;
  const note = await getNote(teamSlug, noteId);
  if (!note) {
    return NextResponse.json({ error: "ノートが見つかりません。" }, { status: 404 });
  }
  if (commentId === null && !isNoteWritten(note)) {
    return NextResponse.json({ error: "まだ書いていないノートには、スタンプを付けられません。" }, { status: 400 });
  }
  if (commentId !== null && !(await isCommentOnNote(commentId, note.id))) {
    return NextResponse.json({ error: "コメントが見つかりません。" }, { status: 404 });
  }

  const saved = await setNoteStamp({
    noteId: note.id,
    commentId,
    memberId: current.id,
    key: payload.stamp,
    on: payload.on,
  });
  if (!saved) {
    return NextResponse.json({ error: "ノートが見つかりません。" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
