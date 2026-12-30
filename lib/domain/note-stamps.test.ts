import { describe, expect, it } from "vitest";
import {
  NOTE_STAMPS,
  applyNoteStamp,
  formatStampPeople,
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

  it("その対象の分だけを、決まった順で数える。人は重なりなしで、先に押した順", () => {
    const summary = summarizeNoteStamps(stamps, { noteId: "n1", commentId: null }, "a");
    expect(summary.groups.map(({ key, count, mine }) => ({ key, count, mine }))).toEqual([
      { key: "like", count: 2, mine: true },
      { key: "ok", count: 1, mine: false },
    ]);
    expect(summary.groups[0].memberNames).toEqual(["名前a", "名前b"]);
    expect(summary.people).toEqual(["名前b", "名前a"]);
  });

  it("コメントの分は、ノート全体の分と混ざらない", () => {
    const summary = summarizeNoteStamps(stamps, { noteId: "n1", commentId: "c1" }, "a");
    expect(summary.groups.map((group) => group.key)).toEqual(["like"]);
    expect(summary.people).toEqual(["名前c"]);
  });

  it("同じ表示名の別の人は、別の人として数える", () => {
    const same = [stamp("a", "like"), { ...stamp("b", "like"), memberName: "名前a" }];
    expect(summarizeNoteStamps(same, { noteId: "n1", commentId: null }, null).people).toHaveLength(2);
  });
});

describe("formatStampPeople", () => {
  it("1人なら名前だけ、2人からは「ほか」", () => {
    expect(formatStampPeople([])).toBe("");
    expect(formatStampPeople(["15林"])).toBe("15林");
    expect(formatStampPeople(["15林", "7佐藤", "3田中"])).toBe("15林 ほか2人");
  });
});
