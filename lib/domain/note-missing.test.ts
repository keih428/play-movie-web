import { describe, expect, it } from "vitest";
import { listMissingNotesByWeek, noteKey, noteWrittenRate } from "@/lib/domain/note-missing";

// 2026-11-28 は土曜。今週は 11/23(月)〜11/29(日)、先週は 11/16〜11/22。
const today = "2026-11-28";
const practiceDates = ["2026-11-15", "2026-11-17", "2026-11-22", "2026-11-24", "2026-11-26", "2026-11-28"];
const members = [
  { id: "a", name: "1青木" },
  { id: "b", name: "2石田" },
];

describe("listMissingNotesByWeek", () => {
  it("今週(昨日まで)と先週の、出席して書いていない日を人ごとに出す", () => {
    const weeks = listMissingNotesByWeek({
      today,
      practiceDates,
      members,
      absentKeys: new Set([noteKey("b", "2026-11-24")]),
      writtenKeys: new Set([noteKey("a", "2026-11-24"), noteKey("a", "2026-11-17"), noteKey("a", "2026-11-22")]),
    });

    expect(weeks).toEqual([
      {
        weekStart: "2026-11-23",
        weekEnd: "2026-11-29",
        dates: ["2026-11-24", "2026-11-26"],
        expected: 3,
        written: 1,
        missing: [
          { memberId: "a", name: "1青木", dates: ["2026-11-26"] },
          { memberId: "b", name: "2石田", dates: ["2026-11-26"] },
        ],
      },
      {
        weekStart: "2026-11-16",
        weekEnd: "2026-11-22",
        dates: ["2026-11-17", "2026-11-22"],
        expected: 4,
        written: 2,
        missing: [{ memberId: "b", name: "2石田", dates: ["2026-11-17", "2026-11-22"] }],
      },
    ]);
  });

  it("今日の練習と、先々週より前は数えない", () => {
    const [thisWeek, lastWeek] = listMissingNotesByWeek({
      today,
      practiceDates,
      members,
      absentKeys: new Set(),
      writtenKeys: new Set(),
    });
    expect(thisWeek.dates).not.toContain("2026-11-28");
    expect(lastWeek.dates).not.toContain("2026-11-15");
  });

  it("月曜で今週に数える日がなければ、先週だけ", () => {
    const weeks = listMissingNotesByWeek({
      today: "2026-11-23",
      practiceDates,
      members,
      absentKeys: new Set(),
      writtenKeys: new Set(),
    });
    expect(weeks.map((week) => week.weekStart)).toEqual(["2026-11-16"]);
  });

  it("みんな書いていれば、名前は出ない", () => {
    const written = new Set(members.flatMap((member) => practiceDates.map((date) => noteKey(member.id, date))));
    const weeks = listMissingNotesByWeek({ today, practiceDates, members, absentKeys: new Set(), writtenKeys: written });
    expect(weeks.every((week) => week.missing.length === 0)).toBe(true);
  });
});

describe("noteWrittenRate", () => {
  it("書いた割合を四捨五入する。数える日がなければ null", () => {
    expect(noteWrittenRate({ expected: 3, written: 1 })).toBe(33);
    expect(noteWrittenRate({ expected: 0, written: 0 })).toBeNull();
  });
});
