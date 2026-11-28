import { describe, expect, it } from "vitest";
import { removeFromDuties } from "@/lib/domain/comment-duty";
import { isNotePlayer } from "@/lib/domain/portal";

// a → b → c → d → a の輪
const ring = [
  { commenterId: "a", targetId: "b" },
  { commenterId: "b", targetId: "c" },
  { commenterId: "c", targetId: "d" },
  { commenterId: "d", targetId: "a" },
];

describe("removeFromDuties", () => {
  it("抜いた人の前後をつなぐ。ほかの人の受け持ちは変えない", () => {
    expect(removeFromDuties(ring, new Set(["b"]))).toEqual([
      { commenterId: "c", targetId: "d" },
      { commenterId: "d", targetId: "a" },
      { commenterId: "a", targetId: "c" },
    ]);
  });

  it("続けて並んだ2人を抜いても、輪がつながる", () => {
    const result = removeFromDuties(ring, new Set(["b", "c"]));
    expect(result).toHaveLength(2);
    expect(result).toEqual(
      expect.arrayContaining([
        { commenterId: "a", targetId: "d" },
        { commenterId: "d", targetId: "a" },
      ]),
    );
  });

  it("2人より少なくなったら、当番はなし", () => {
    expect(removeFromDuties(ring, new Set(["a", "b", "c"]))).toEqual([]);
  });
});

describe("isNotePlayer", () => {
  it("ポジションがあって、休部中でない人だけ", () => {
    expect(isNotePlayer({ position: "OH", onLeave: false })).toBe(true);
    expect(isNotePlayer({ position: "OH", onLeave: true })).toBe(false);
    expect(isNotePlayer({ position: null, onLeave: false })).toBe(false);
  });
});
