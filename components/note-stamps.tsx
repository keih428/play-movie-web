"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { useMentionMembers } from "@/components/mentions";
import {
  NOTE_STAMPS,
  applyNoteStamp,
  summarizeNoteStamps,
  type NoteStamp,
  type NoteStampKey,
} from "@/lib/domain/note-stamps";
import { buildTeamApiPath } from "@/lib/domain/team";

type StampTarget = { noteId: string; commentId: string | null };

export type NoteStampControl = {
  stamps: NoteStamp[];
  error: (StampTarget & { message: string }) | null;
  press: (target: StampTarget, key: NoteStampKey) => void;
};

/**
 * スタンプの一覧と、押したときの動き。押した瞬間に画面を変えて、送れなかったらその1つだけ戻す
 * (同時に押したほかのスタンプは戻さない)。
 */
export function useNoteStamps(initialStamps: NoteStamp[], teamSlug: string): NoteStampControl {
  const router = useRouter();
  const { members, currentId } = useMentionMembers();
  const [stamps, setStamps] = useState(initialStamps);
  const [error, setError] = useState<NoteStampControl["error"]>(null);
  // 送信中のスタンプ。同じものを続けて押しても、終わるまで次は送らない(順番が入れ替わらないように)。
  const sending = useRef(new Set<string>());

  async function press(target: StampTarget, key: NoteStampKey) {
    const me = members.find((member) => member.id === currentId);
    const sendingKey = `${target.noteId}:${target.commentId ?? ""}:${key}`;
    if (!me || sending.current.has(sendingKey)) {
      return;
    }
    const stamp: NoteStamp = { ...target, memberId: me.id, memberName: me.displayName, key };
    const on = applyNoteStamp(stamps, stamp, true) !== stamps;
    sending.current.add(sendingKey);
    setError(null);
    setStamps((previous) => applyNoteStamp(previous, stamp, on));
    try {
      const response = await fetch(buildTeamApiPath(`/api/portal/notes/${target.noteId}/stamps`, teamSlug), {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ commentId: target.commentId, stamp: key, on }),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new StampError(payload.error);
      }
      // ほかの画面へ移って「戻る」と、前に読んだデータで描き直されて押す前に戻って見えるので、読み直しておく。
      router.refresh();
    } catch (caught) {
      setStamps((previous) => applyNoteStamp(previous, stamp, !on));
      const fallback = `スタンプを${on ? "付けられ" : "外せ"}ませんでした。もう一度押してください。`;
      setError({ ...target, message: (caught instanceof StampError && caught.message) || fallback });
    } finally {
      sending.current.delete(sendingKey);
    }
  }

  return { stamps, error, press };
}

/** サーバーが理由を返したとき。通信の失敗(ブラウザが英語の文を返す)と分ける。 */
class StampError extends Error {}

/** 顔に「＋」の印(スタンプを選ぶ欄を開く)。 */
function StampIcon() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <path d="M20.5 11.5a8.5 8.5 0 1 1-8-8" />
      <path d="M8.5 14.5c1.8 2.2 5.2 2.2 7 0" />
      <path d="M9 9.6v.6M15 9.6v.6M19 2.5v6M16 5.5h6" />
    </svg>
  );
}

/**
 * 1つの対象(ノート全体か、コメント1件)のスタンプの列。押されたものと、選ぶ欄を開く顔の印。
 * 目立ちすぎないよう小さく出し、押した人の名前は開いた欄の中にだけ出す(2026-12-30)。コメントでは、印を名前の行の右端に置く(CSS)。
 * 選ぶ欄は浮かせず、すぐ下に開く(iPhone で浮かせた部品は崩れやすいため)。長押しは文字の選択とぶつかるので使わない。
 */
export function NoteStampBar({ control, noteId, commentId = null }: { control: NoteStampControl; noteId: string; commentId?: string | null }) {
  const { currentId } = useMentionMembers();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const openRef = useRef<HTMLButtonElement>(null);
  const target = { noteId, commentId };
  const groups = summarizeNoteStamps(control.stamps, target, currentId);
  const mine = new Set<string>(groups.filter((group) => group.mine).map((group) => group.key));
  const error = control.error?.noteId === noteId && control.error.commentId === commentId ? control.error.message : "";

  return (
    <div className="tp-stamps">
      <div className="tp-stamp-row">
        {groups.map((group) => (
          <button
            key={group.key}
            type="button"
            className="tp-stamp"
            aria-pressed={group.mine}
            aria-label={`${group.name} ${group.count}人`}
            onClick={() => control.press(target, group.key)}
          >
            <span>{group.label}</span>
            <span className="tp-stamp-count">{group.count}</span>
          </button>
        ))}
        <button
          ref={openRef}
          type="button"
          className="tp-stamp-open"
          aria-label={groups.length > 0 ? "スタンプを選ぶ・押した人を見る" : "スタンプを選ぶ"}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen(!open)}
        >
          <StampIcon />
          {/* まだ誰も押していないノートでは、印だけだと何か分かりにくいので言葉も添える。 */}
          {commentId === null && groups.length === 0 ? <span>スタンプ</span> : null}
        </button>
      </div>

      {open ? (
        <div id={panelId} className="tp-stamp-panel">
          {[true, false].map((emoji) => (
            <div key={String(emoji)} className="tp-stamp-row">
              {NOTE_STAMPS.filter((stamp) => stamp.emoji === emoji).map((stamp) => (
                <button
                  key={stamp.key}
                  type="button"
                  className="tp-stamp tp-stamp-choice"
                  data-emoji={emoji ? "" : undefined}
                  aria-pressed={mine.has(stamp.key)}
                  aria-label={stamp.name}
                  onClick={() => {
                    control.press(target, stamp.key);
                    setOpen(false);
                    // 選んだボタンは欄ごと消えるので、キーボードや読み上げの位置を印に戻す。
                    openRef.current?.focus();
                  }}
                >
                  {stamp.label}
                </button>
              ))}
            </div>
          ))}
          <span className="tp-stamp-hint">Slack には知らせません</span>
          {groups.length > 0 ? (
            <div className="tp-stamp-names">
              {groups.map((group) => (
                <div key={group.key}>
                  <b>{group.label}</b> {group.memberNames.join("、")}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <span className="tp-error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

/** ノート全体に押すスタンプ(1つのノートの画面・マイプレー)。別のノートに替わる画面では key にノートの ID を渡す。 */
export function NoteStamps({ noteId, initialStamps, teamSlug }: { noteId: string; initialStamps: NoteStamp[]; teamSlug: string }) {
  const control = useNoteStamps(initialStamps, teamSlug);
  return <NoteStampBar control={control} noteId={noteId} />;
}
