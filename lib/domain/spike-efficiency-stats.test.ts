import { describe, expect, it } from "vitest";
import {
  formatSpikeEfficiency,
  isDefaultSpiker,
  isSpikeSetDone,
  rankSpikeEfficiency,
  spikeEfficiency,
  spikeEfficiencyAttempts,
  type SpikeEfficiencyCount,
} from "@/lib/domain/spike-efficiency-stats";

const count = (memberId: string, kill: number, dug: number, miss: number): SpikeEfficiencyCount => ({
  memberId,
  kill,
  dug,
  miss,
});

describe("spikeEfficiency", () => {
  it("(決定 − ミス)÷ 打数。拾われた球は0点だが、打数には入れる", () => {
    expect(spikeEfficiencyAttempts(count("a", 5, 3, 2))).toBe(10);
    expect(spikeEfficiency(count("a", 5, 3, 2))).toBe(30);
  });

  it("小数1桁の%。ミスが多いとマイナス、打数が0なら —", () => {
    expect(formatSpikeEfficiency(count("a", 20, 44, 8))).toBe("16.7%");
    expect(formatSpikeEfficiency(count("a", 10, 15, 15))).toBe("-12.5%");
    expect(formatSpikeEfficiency(count("a", 0, 0, 0))).toBe("—");
  });
});

describe("isSpikeSetDone", () => {
  it("サイドは10本ごと、ミドルは18本ごと", () => {
    expect(isSpikeSetDone("OH", 10)).toBe(true);
    expect(isSpikeSetDone("OP", 20)).toBe(true);
    expect(isSpikeSetDone("OH", 18)).toBe(false);
    expect(isSpikeSetDone("MB", 18)).toBe(true);
    expect(isSpikeSetDone("MB", 36)).toBe(true);
    expect(isSpikeSetDone("MB", 10)).toBe(false);
    expect(isSpikeSetDone("OH", 0)).toBe(false);
  });

  it("手で足したセッター・リベロは10本ごと", () => {
    expect(isSpikeSetDone("S", 10)).toBe(true);
    expect(isSpikeSetDone("Li", 10)).toBe(true);
    expect(isSpikeSetDone("Li", 18)).toBe(false);
  });
});

describe("rankSpikeEfficiency", () => {
  it("同じ人のメニューを足し、効果率の高い順。20本に届かない人は下に、順位なしで", () => {
    const rows = rankSpikeEfficiency([
      count("side", 4, 4, 2),
      count("middle", 9, 6, 3),
      count("side", 5, 5, 0),
      count("middle", 9, 9, 0),
      count("once", 18, 0, 0),
    ]);
    expect(rows.map((row) => [row.memberId, row.attempts, row.rank])).toEqual([
      ["middle", 36, 1],
      ["side", 20, 2],
      ["once", 18, null],
    ]);
  });

  it("10本と18本が混ざっても、同じ効果率は同じ順位で、次は1つ飛ばす", () => {
    const rows = rankSpikeEfficiency([count("a", 5, 5, 0), count("b", 9, 9, 0), count("c", 1, 8, 1)], 1);
    expect(rows.map((row) => [row.memberId, row.rank])).toEqual([
      ["b", 1],
      ["a", 1],
      ["c", 3],
    ]);
  });
});

it("最初に選ぶ打つ人は OH・OP・MB", () => {
  expect(isDefaultSpiker("MB")).toBe(true);
  expect(isDefaultSpiker("S")).toBe(false);
  expect(isDefaultSpiker("Li")).toBe(false);
  expect(isDefaultSpiker(null)).toBe(false);
});
