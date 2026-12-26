import { describe, expect, it } from "vitest";
import {
  canRecordDrillStats,
  DRILL_NAME_SLOTS,
  drillKindOfSpikeForm,
  drillKindOfTab,
  emptyGradeCounts,
  getErrorRate,
  getGoodRate,
  normalizeDrillName,
  isDrillKind,
  parseSpikeForm,
  statsListQuery,
  parseStatsTab,
  splitDrillNameSlot,
  tableDrillCounts,
  totalOf,
  withDrillNameBase,
  withDrillNameSlot,
} from "@/lib/domain/drill-stats";

describe("マネージャーの集計", () => {
  it("集計を付けられるのは、スタッフ(ポジションのない人)全員と、システム担当", () => {
    const player = { position: "OH" as const, isSystemAdmin: false };
    expect(canRecordDrillStats({ position: null, isSystemAdmin: false })).toBe(true);
    expect(canRecordDrillStats({ ...player, isSystemAdmin: true })).toBe(true);
    expect(canRecordDrillStats(player)).toBe(false);
  });

  it("本数を部員・スキル・評価の表にまとめ、割合を出す", () => {
    const table = tableDrillCounts([
      { memberId: "a", skill: "serve", grade: "#", count: 2 },
      { memberId: "a", skill: "serve", grade: "+", count: 3 },
      { memberId: "a", skill: "serve", grade: "=", count: 5 },
      { memberId: "a", skill: "dig", grade: "!", count: 1 },
    ]);
    const serve = table.get("a")!.serve;
    expect(totalOf(serve)).toBe(10);
    expect(getGoodRate(serve)).toBe(50);
    expect(getErrorRate(serve)).toBe(50);
    expect(totalOf(table.get("a")!.dig)).toBe(1);
    expect(getGoodRate(emptyGradeCounts())).toBeNull();
  });

  it("メニューの名前は空白を整え、空や長すぎるものは受け付けない", () => {
    expect(normalizeDrillName("  サーブ練  1  ")).toBe("サーブ練 1");
    expect(normalizeDrillName("   ")).toBeNull();
    expect(normalizeDrillName("あ".repeat(41))).toBeNull();
  });

  it("枠のボタンは、名前の後ろに半角スペースと枠を付け、すでにあれば付け替える", () => {
    expect(withDrillNameSlot("サーブ練", "AB")).toBe("サーブ練 AB");
    expect(withDrillNameSlot("サーブ練 AB", "C")).toBe("サーブ練 C");
    expect(withDrillNameSlot("サーブ練 C", "AB")).toBe("サーブ練 AB");
    expect(withDrillNameSlot("サーブ練 AB", "AB")).toBe("サーブ練 AB");
    expect(withDrillNameSlot("サーブ練  ", "C")).toBe("サーブ練 C");
    // 名前が空なら枠だけ。枠だけの名前も付け替える
    expect(withDrillNameSlot("", "AB")).toBe("AB");
    expect(withDrillNameSlot("AB", "C")).toBe("C");
    // 空白なしでくっついた文字は枠と見ない
    expect(withDrillNameSlot("サーブ練C", "AB")).toBe("サーブ練C AB");
  });

  it("枠は A・B・C・AB・BC・ABC の6つ。どれからどれにも付け替えられ、AC は枠と見ない", () => {
    expect(DRILL_NAME_SLOTS).toEqual(["A", "B", "C", "AB", "BC", "ABC"]);
    for (const from of DRILL_NAME_SLOTS) {
      for (const to of DRILL_NAME_SLOTS) {
        expect(withDrillNameSlot(`サーブ練 ${from}`, to)).toBe(`サーブ練 ${to}`);
      }
    }
    expect(splitDrillNameSlot("ゲーム ABC")).toEqual({ base: "ゲーム", slot: "ABC" });
    expect(splitDrillNameSlot("ゲーム BC")).toEqual({ base: "ゲーム", slot: "BC" });
    expect(withDrillNameSlot("サーブ練 AC", "A")).toBe("サーブ練 AC A");
  });

  it("6つのどの枠でも、候補のボタンで枠が残り、上限を超えない", () => {
    for (const slot of DRILL_NAME_SLOTS) {
      expect(withDrillNameBase(`ゲーム ${slot}`, "サーブ練")).toBe(`サーブ練 ${slot}`);
      const long = withDrillNameSlot("あ".repeat(40), slot);
      expect(long).toBe(`${"あ".repeat(40 - slot.length - 1)} ${slot}`);
      expect(normalizeDrillName(long)).not.toBeNull();
    }
  });

  it("手で打った名前でも、終わりが「空白+枠」なら枠と見なす", () => {
    expect(withDrillNameSlot("パターン A", "AB")).toBe("パターン AB");
    expect(withDrillNameBase("プラン B", "スパイク練習")).toBe("スパイク練習 B");
    // くっついているものは枠と見なさない
    expect(withDrillNameSlot("Bパス", "C")).toBe("Bパス C");
  });

  it("枠を付けても、名前の長さの上限を超えない(前を削って枠は残す)", () => {
    const long = "あ".repeat(40);
    expect(withDrillNameSlot(long, "AB")).toBe(`${"あ".repeat(37)} AB`);
    expect(withDrillNameSlot(long, "AB").length).toBe(40);
    expect(withDrillNameSlot(`${"あ".repeat(37)} AB`, "C")).toBe(`${"あ".repeat(37)} C`);
    expect(normalizeDrillName(withDrillNameSlot(long, "C"))).not.toBeNull();
    // 上限ちょうどの名前で、枠を付け替えて長さが変わるとき
    expect(withDrillNameSlot(`${"あ".repeat(38)} C`, "AB")).toBe(`${"あ".repeat(37)} AB`);
    // 絵文字を半分に割らない
    const emoji = withDrillNameSlot("😀".repeat(20), "AB");
    expect(emoji).toBe(`${"😀".repeat(18)} AB`);
    expect(normalizeDrillName(emoji)).not.toBeNull();
  });

  it("空白だけの名前や全角の空白も扱う", () => {
    expect(withDrillNameSlot("   ", "AB")).toBe("AB");
    expect(withDrillNameSlot("サーブ練\u3000AB", "C")).toBe("サーブ練 C");
    expect(withDrillNameBase("サーブ練 AB", "  ")).toBe("AB");
  });

  it("名前の候補のボタンは、いま付いている枠を残して名前を入れ替える", () => {
    expect(withDrillNameBase("ゲーム AB", "サーブ練")).toBe("サーブ練 AB");
    expect(withDrillNameBase("ゲーム C", "サーブ練")).toBe("サーブ練 C");
    expect(withDrillNameBase("ゲーム", "サーブ練")).toBe("サーブ練");
    expect(withDrillNameBase("", "サーブ練")).toBe("サーブ練");
    expect(withDrillNameBase("AB", "サーブ練")).toBe("サーブ練 AB");
  });

  it("名前を枠より前と枠に分ける", () => {
    expect(splitDrillNameSlot("スパイク練習 AB")).toEqual({ base: "スパイク練習", slot: "AB" });
    expect(splitDrillNameSlot("C")).toEqual({ base: "", slot: "C" });
    expect(splitDrillNameSlot("レセプション")).toEqual({ base: "レセプション", slot: null });
  });
});

describe("集計のタブ", () => {
  it("?tab= からタブを決め、前の ?skill=dig のリンクはディグへ", () => {
    expect(parseStatsTab("spike")).toBe("spike");
    expect(parseStatsTab(undefined, "dig")).toBe("dig");
    expect(parseStatsTab("other")).toBe("spike");
    expect(parseStatsTab("reception")).toBe("reception");
    expect(drillKindOfTab("reception")).toBe("reception");
    expect(drillKindOfTab("dig")).toBe("serve_dig");
    expect(drillKindOfTab("spike")).toBe("spike");
    expect(drillKindOfTab("serving")).toBe("serving");
    expect(drillKindOfTab("serve")).toBe("serve_dig");
  });

  it("スパイクの数え方は、何もなければ効果率。前の形(チーム戦)も選べる", () => {
    expect(parseSpikeForm(undefined)).toBe("efficiency");
    expect(parseSpikeForm("team")).toBe("team");
    expect(drillKindOfSpikeForm("efficiency")).toBe("spike_efficiency");
    expect(drillKindOfSpikeForm("team")).toBe("spike");
    expect(isDrillKind("spike_efficiency")).toBe(true);
  });

  it("メニューの画面から、同じ一覧へ戻る", () => {
    expect(statsListQuery("spike", null)).toBe("tab=spike&form=team");
    expect(statsListQuery("spike_efficiency", null)).toBe("tab=spike&form=efficiency");
    expect(statsListQuery("serve_dig", "dig")).toBe("tab=dig");
    expect(statsListQuery("serve_dig", null)).toBe("tab=serve");
    expect(statsListQuery("reception", null)).toBe("tab=reception");
  });
});
