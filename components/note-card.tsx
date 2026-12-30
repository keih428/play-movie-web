"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { MemberAvatar } from "@/components/member-avatar";
import { NoteComments } from "@/components/note-comments";
import { NoteMedia, PhotoPicker } from "@/components/note-media";
import { NoteStampBar, useNoteStamps } from "@/components/note-stamps";
import {
  NOTE_BODY_MAX,
  NOTE_REQUEST_MAX,
  NOTE_TEAM_MESSAGE_LABEL,
  NOTE_TEAM_MESSAGE_MAX,
  formatNoteDate,
  isNoteWritten,
  type Note,
  type NoteComment,
} from "@/lib/domain/notes";
import type { NoteStamp } from "@/lib/domain/note-stamps";
import { buildTeamApiPath, buildTeamNotesPath } from "@/lib/domain/team";
import { JaText } from "@/components/ja-text";
import { LinkedText } from "@/components/linked-text";

type NoteCardProps = {
  note: Note;
  comments: NoteComment[];
  // このノートと、そのコメントに付いたスタンプ。
  stamps: NoteStamp[];
  // 書いた本人は、編集と削除ができる。
  isMine: boolean;
  // システム担当は、ほかの人のノートも削除できる(2026-11-01 にトレーニング担当から移した)。
  canDelete: boolean;
  // 今週、自分がコメント当番で受け持っている人のノート。
  isDutyTarget?: boolean;
  teamSlug: string;
  unread?: number;
  // 書いた人の、そのノートの月のマイルストーン(名前の横に出す。2026-10-31 から)。
  milestone?: string | null;
};

// 一覧で並べるアイコンの数(それより多い人は「+2」のようにまとめる)。
const AVATAR_LIMIT = 5;

/**
 * 一覧に出す1つぶんのノート。コメントは、その場で開いて読み書きできる。誰がコメントしているかは、背番号のアイコンで並べる。
 * 編集・削除も、右上の「…」からその場でできる(けーいちの決定、2026-10-20:ノートのページへ移らなくてよいように)。
 */
export function NoteCard({
  note: initialNote,
  comments: initialComments,
  stamps: initialStamps,
  isMine,
  canDelete,
  isDutyTarget = false,
  teamSlug,
  unread = 0,
  milestone = null,
}: NoteCardProps) {
  const router = useRouter();
  const [note, setNote] = useState(initialNote);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [comments, setComments] = useState(initialComments);
  // コメントは閉じると作り直されるので、スタンプはカードの側で持つ。
  const stampControl = useNoteStamps(initialStamps, teamSlug);
  const [unreadLeft, setUnreadLeft] = useState(unread);
  const [menuOpen, setMenuOpen] = useState(false);
  const [mode, setMode] = useState<"view" | "edit" | "delete" | "deleted">(
    "view",
  );
  const [body, setBody] = useState(note.body);
  const [request, setRequest] = useState(note.request);
  const [teamMessage, setTeamMessage] = useState(note.teamMessage);
  const [photoIds, setPhotoIds] = useState(note.photoIds);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const menuRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLParagraphElement>(null);
  // 本文が途中で切れているか(長い本文は途中までにして、「全文を表示」で開く)。表示の高さで決める。
  const [isLong, setIsLong] = useState(false);

  useEffect(() => {
    const element = bodyRef.current;
    if (element && !expanded) {
      setIsLong(element.scrollHeight > element.clientHeight + 1);
    }
  }, [note.body, expanded, mode]);

  // メニューの外を押したら閉じる。
  useEffect(() => {
    if (!menuOpen) {
      return;
    }
    const close = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [menuOpen]);

  // コメントした人(重なりなし、最初にコメントした順)。
  const commenters = comments.filter(
    (comment, index) =>
      comments.findIndex((entry) => entry.memberId === comment.memberId) ===
      index,
  );
  const commentStampCount = stampControl.stamps.filter((stamp) => stamp.commentId !== null).length;
  const hasMenu = isMine || canDelete;

  function toggleComments() {
    const next = !open;
    setOpen(next);
    // 自分のノートの新着を開いたら、読んだことにして、上のメニューの新着の数も消す。
    if (next && isMine && unreadLeft > 0) {
      setUnreadLeft(0);
      void fetch(
        buildTeamApiPath(`/api/portal/notes/${note.id}/seen`, teamSlug),
        { method: "POST" },
      ).then(() => router.refresh());
    }
  }

  async function save() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        buildTeamApiPath("/api/portal/notes", teamSlug),
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            date: note.practiceDate,
            body,
            request,
            teamMessage,
            photoIds,
          }),
        },
      );
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(
          payload.error ?? "保存できませんでした。もう一度試してください。",
        );
      }
      setNote({
        ...note,
        body: body.trim(),
        request: request.trim(),
        teamMessage: teamMessage.trim(),
        photoIds,
      });
      setMode("view");
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "保存できませんでした。",
      );
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        buildTeamApiPath(`/api/portal/notes/${note.id}`, teamSlug),
        { method: "DELETE" },
      );
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(
          payload.error ?? "削除できませんでした。もう一度試してください。",
        );
      }
      setMode("deleted");
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "削除できませんでした。",
      );
    } finally {
      setBusy(false);
    }
  }

  if (mode === "deleted") {
    return (
      <p className="tp-message">
        {formatNoteDate(note.practiceDate)}のノートを削除しました。
      </p>
    );
  }

  return (
    <article className="tp-card tp-notecard">
      <div className="tp-dayhead">
        <span className="tp-when">{formatNoteDate(note.practiceDate)}</span>
        {/* 名前を押すと、その人のノート(書いていない日にもコメントできる)へ */}
        <Link
          className="tp-what"
          href={`${buildTeamNotesPath(teamSlug)}/member?id=${note.memberId}`}
        >
          {note.memberName}
        </Link>
        <span className="tp-time">{note.position ?? ""}</span>
        {milestone ? (
          <span
            className="tp-milestone-chip"
            title={`${note.memberName}さんの今月のマイルストーン:${milestone}`}
          >
            <b>目標</b>
            <JaText>{milestone}</JaText>
          </span>
        ) : null}
        {isDutyTarget ? <span className="tp-duty-badge">当番</span> : null}
        {hasMenu && mode === "view" ? (
          <div className="tp-kebab" ref={menuRef}>
            <button
              type="button"
              className="tp-kebab-button"
              aria-label="ノートのメニュー"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(!menuOpen)}
            >
              …
            </button>
            {menuOpen ? (
              <div className="tp-kebab-menu" role="menu">
                {isMine ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setBody(note.body);
                      setRequest(note.request);
                      setTeamMessage(note.teamMessage);
                      setPhotoIds(note.photoIds);
                      setMode("edit");
                      setMenuOpen(false);
                    }}
                  >
                    編集
                  </button>
                ) : null}
                <button
                  type="button"
                  role="menuitem"
                  className="tp-kebab-danger"
                  onClick={() => {
                    setMode("delete");
                    setMenuOpen(false);
                  }}
                >
                  削除
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {mode === "edit" ? (
        <div className="tp-note-edit">
          <div className="tp-field">
            <label htmlFor={`note-body-${note.id}`}>
              練習で気付いたこと・次にやること
            </label>
            <textarea
              id={`note-body-${note.id}`}
              rows={6}
              maxLength={NOTE_BODY_MAX}
              value={body}
              onChange={(event) => setBody(event.target.value)}
            />
          </div>
          <div className="tp-field">
            <label htmlFor={`note-request-${note.id}`}>
              リーダーへ(反応してほしいこと。なければ空のまま)
            </label>
            <textarea
              id={`note-request-${note.id}`}
              rows={2}
              maxLength={NOTE_REQUEST_MAX}
              value={request}
              onChange={(event) => setRequest(event.target.value)}
            />
          </div>
          <div className="tp-field">
            <label htmlFor={`note-team-${note.id}`}>
              チームへ(チーム全体への振り返り。なければ空のまま)
            </label>
            <textarea
              id={`note-team-${note.id}`}
              rows={2}
              maxLength={NOTE_TEAM_MESSAGE_MAX}
              value={teamMessage}
              onChange={(event) => setTeamMessage(event.target.value)}
            />
          </div>
          <div className="tp-field">
            <span>写真</span>
            <PhotoPicker photoIds={photoIds} onChange={setPhotoIds} teamSlug={teamSlug} onBusyChange={setUploading} />
          </div>
          <div className="tp-actions">
            <button
              type="button"
              className="tp-button"
              disabled={busy || uploading || !body.trim()}
              onClick={save}
            >
              {busy ? "保存中…" : "保存"}
            </button>
            <button
              type="button"
              className="tp-button tp-ghost"
              disabled={busy}
              onClick={() => setMode("view")}
            >
              やめる
            </button>
          </div>
        </div>
      ) : (
        <>
          <p
            ref={bodyRef}
            className={`tp-note-body${expanded ? "" : " tp-note-clamp"}`}
          >
            {note.body ? (
              <LinkedText text={note.body} />
            ) : (
              <span className="tp-muted">
                (まだ書いていません。コメントだけ付いています)
              </span>
            )}
          </p>
          {isLong ? (
            <button
              type="button"
              className="tp-note-expand"
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? "たたむ" : "全文を表示"}
            </button>
          ) : null}
          {note.request ? (
            <p className="tp-request">
              <b>リーダーへ</b>
              <LinkedText text={note.request} />
            </p>
          ) : null}
          {note.teamMessage ? (
            <p className="tp-request tp-team-message">
              <b>{NOTE_TEAM_MESSAGE_LABEL}</b>
              <LinkedText text={note.teamMessage} />
            </p>
          ) : null}
          <NoteMedia
            photoIds={note.photoIds}
            texts={[note.body, note.request, note.teamMessage]}
            teamSlug={teamSlug}
          />
          {isNoteWritten(note) ? <NoteStampBar control={stampControl} noteId={note.id} /> : null}
        </>
      )}

      {mode === "delete" ? (
        <div className="tp-note-delete">
          <p className="tp-small">
            このノートを削除します。付いているコメントとスタンプも消えて、元に戻せません。
          </p>
          <div className="tp-actions">
            <button
              type="button"
              className="tp-button tp-danger"
              disabled={busy}
              onClick={remove}
            >
              {busy ? "削除中…" : "削除する"}
            </button>
            <button
              type="button"
              className="tp-button tp-ghost"
              disabled={busy}
              onClick={() => setMode("view")}
            >
              やめる
            </button>
          </div>
        </div>
      ) : null}

      {error ? (
        <p className="tp-error" role="alert">
          {error}
        </p>
      ) : null}

      {mode === "view" ? (
        <div className="tp-note-foot">
          <button
            type="button"
            className="tp-note-toggle"
            aria-expanded={open}
            onClick={toggleComments}
          >
            {commenters.length > 0 ? (
              <span className="tp-avatars" aria-hidden="true">
                {commenters.slice(0, AVATAR_LIMIT).map((comment) => (
                  <MemberAvatar
                    key={comment.memberId}
                    name={comment.memberName}
                    number={comment.memberNumber}
                  />
                ))}
                {commenters.length > AVATAR_LIMIT ? (
                  <span className="tp-avatar tp-avatar-more">
                    +{commenters.length - AVATAR_LIMIT}
                  </span>
                ) : null}
              </span>
            ) : null}
            <span>
              {comments.length > 0
                ? `コメント ${comments.length}件`
                : "コメントする"}
              {commentStampCount > 0 ? `・スタンプ ${commentStampCount}` : ""}
            </span>
            {unreadLeft > 0 ? (
              <span className="tp-unread">新着 {unreadLeft}</span>
            ) : null}
            <span className="tp-note-chevron" aria-hidden="true">
              {open ? "▲" : "▼"}
            </span>
          </button>
        </div>
      ) : null}
      {open && mode === "view" ? (
        <NoteComments
          compact
          initialComments={comments}
          noteId={note.id}
          teamSlug={teamSlug}
          onChange={setComments}
          stampControl={stampControl}
        />
      ) : null}
    </article>
  );
}
