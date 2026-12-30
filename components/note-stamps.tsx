"use client";

import { useId, useRef, useState } from "react";
import { useMentionMembers } from "@/components/mentions";
import {
  NOTE_STAMPS,
  applyNoteStamp,
  formatStampPeople,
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

/**
 * 1つの対象(ノート全体か、コメント1件)のスタンプの列。押されたものと「スタンプ＋」、その下に押した人。
 * 選ぶ欄は浮かせず、すぐ下に開く(iPhone で浮かせた部品は崩れやすいため)。長押しは文字の選択とぶつかるので使わない。
 */
export function NoteStampBar({ control, noteId, commentId = null }: { control: NoteStampControl; noteId: string; commentId?: string | null }) {
  const { currentId } = useMentionMembers();
  const [picking, setPicking] = useState(false);
  const [showPeople, setShowPeople] = useState(false);
  const pickerId = useId();
  const peopleId = useId();
  const target = { noteId, commentId };
  const { groups, people } = summarizeNoteStamps(control.stamps, target, currentId);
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
          type="button"
          className="tp-stamp tp-stamp-add"
          aria-expanded={picking}
          aria-controls={pickerId}
          onClick={() => setPicking(!picking)}
        >
          {picking ? "とじる" : "スタンプ＋"}
        </button>
      </div>

      {picking ? (
        <div id={pickerId} className="tp-stamp-picker">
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
                    setPicking(false);
                  }}
                >
                  {stamp.label}
                </button>
              ))}
            </div>
          ))}
          <span className="tp-small tp-muted">スタンプは Slack に通知しません。もう一度押すと外れます。</span>
        </div>
      ) : null}

      {people.length > 0 ? (
        <button
          type="button"
          className="tp-stamp-people"
          aria-expanded={showPeople}
          aria-controls={peopleId}
          onClick={() => setShowPeople(!showPeople)}
        >
          {formatStampPeople(people)} <span aria-hidden="true">{showPeople ? "▲" : "▼"}</span>
        </button>
      ) : null}
      {showPeople && people.length > 0 ? (
        <div id={peopleId} className="tp-stamp-names">
          {groups.map((group) => (
            <div key={group.key}>
              <b>{group.label}</b> {group.memberNames.join("、")}
            </div>
          ))}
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
