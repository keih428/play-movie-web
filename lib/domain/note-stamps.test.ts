import { describe, expect, it } from "vitest";
import {
  NOTE_STAMPS,
  applyNoteStamp,
  isNoteStampKey,
  summarizeNoteStamps,
  type NoteStamp,
} from "@/lib/domain/note-stamps";

function stamp(memberId: string, key: NoteStamp["key"], commentId: string | null = null, noteId = "n1"): NoteStamp {
  return { noteId, commentId, memberId, memberName: `名前${memberId}`, key };
}

describe("NOTE_STAMPS", () => {
  it("9種類で、key は重ならない", () => {
    expect(NOTE_STAMPS).toHaveLength(9);
    expect(new Set(NOTE_STAMPS.map((entry) => entry.key)).size).toBe(9);
  });

  it("知らない key は受けない", () => {
    expect(isNoteStampKey("thanks")).toBe(true);
    expect(isNoteStampKey("👍")).toBe(false);
    expect(isNoteStampKey(undefined)).toBe(false);
  });
});

describe("applyNoteStamp", () => {
  it("付ける・外す。同じ状態を2回指定しても変わらない", () => {
    const on = applyNoteStamp([], stamp("a", "like"), true);
    expect(on).toEqual([stamp("a", "like")]);
    expect(applyNoteStamp(on, stamp("a", "like"), true)).toBe(on);
    const off = applyNoteStamp(on, stamp("a", "like"), false);
    expect(off).toEqual([]);
    expect(applyNoteStamp(off, stamp("a", "like"), false)).toBe(off);
  });

  it("ほかの人・ほかの種類・ほかの対象のものは残す", () => {
    const others = [stamp("b", "like"), stamp("a", "clap"), stamp("a", "like", "c1"), stamp("a", "like", null, "n2")];
    expect(applyNoteStamp([...others, stamp("a", "like")], stamp("a", "like"), false)).toEqual(others);
  });
});

describe("summarizeNoteStamps", () => {
  const stamps = [
    stamp("b", "ok"),
    stamp("a", "like"),
    stamp("b", "like"),
    stamp("c", "like", "c1"),
    stamp("c", "fire", null, "n2"),
  ];

  it("その対象の分だけを、決まった順で数える。名前は先に押した順", () => {
    const groups = summarizeNoteStamps([...stamps, stamp("c", "ok")], { noteId: "n1", commentId: null }, "a");
    expect(groups.map(({ key, count, mine, memberNames }) => ({ key, count, mine, memberNames }))).toEqual([
      { key: "like", count: 2, mine: true, memberNames: ["名前a", "名前b"] },
      { key: "ok", count: 2, mine: false, memberNames: ["名前b", "名前c"] },
    ]);
  });

  it("コメントの分は、ノート全体の分と混ざらない", () => {
    const groups = summarizeNoteStamps(stamps, { noteId: "n1", commentId: "c1" }, "a");
    expect(groups.map(({ key, memberNames }) => ({ key, memberNames }))).toEqual([{ key: "like", memberNames: ["名前c"] }]);
  });

  it("誰も押していなければ空", () => {
    expect(summarizeNoteStamps(stamps, { noteId: "n3", commentId: null }, "a")).toEqual([]);
  });
});
