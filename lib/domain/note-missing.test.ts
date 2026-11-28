import { describe, expect, it } from "vitest";
import { listMissingNotes, noteKey, noteWrittenRate } from "@/lib/domain/note-missing";

// 2026-11-28(土)。数えるのは 11/21〜11/27 の7日間。
const today = "2026-11-28";
const practiceDates = ["2026-11-19", "2026-11-21", "2026-11-22", "2026-11-24", "2026-11-26", "2026-11-28"];
const members = [
  { id: "a", name: "1青木" },
  { id: "b", name: "2石田" },
];

describe("listMissingNotes", () => {
  it("直近1週間の、出席して書いていない日を人ごとに出す", () => {
    const summary = listMissingNotes({
      today,
      practiceDates,
      members,
      absentKeys: new Set([noteKey("b", "2026-11-24")]),
      writtenKeys: new Set([noteKey("a", "2026-11-21"), noteKey("a", "2026-11-22"), noteKey("a", "2026-11-24")]),
    });

    expect(summary).toEqual({
      from: "2026-11-21",
      to: "2026-11-27",
      dates: ["2026-11-21", "2026-11-22", "2026-11-24", "2026-11-26"],
      expected: 7,
      written: 3,
      missing: [
        { memberId: "a", name: "1青木", dates: ["2026-11-26"] },
        { memberId: "b", name: "2石田", dates: ["2026-11-21", "2026-11-22", "2026-11-26"] },
      ],
    });
  });

  it("今日の練習と、8日以上前は数えない", () => {
    const { dates } = listMissingNotes({ today, practiceDates, members, absentKeys: new Set(), writtenKeys: new Set() });
    expect(dates).not.toContain("2026-11-28");
    expect(dates).not.toContain("2026-11-19");
  });

  it("みんな書いていれば、名前は出ない", () => {
    const written = new Set(members.flatMap((member) => practiceDates.map((date) => noteKey(member.id, date))));
    const summary = listMissingNotes({ today, practiceDates, members, absentKeys: new Set(), writtenKeys: written });
    expect(summary.missing).toEqual([]);
  });
});

describe("noteWrittenRate", () => {
  it("書いた割合を四捨五入する。数える日がなければ null", () => {
    expect(noteWrittenRate({ expected: 3, written: 1 })).toBe(33);
    expect(noteWrittenRate({ expected: 0, written: 0 })).toBeNull();
  });
});
