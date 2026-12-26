"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  DRILL_NAME_MAX,
  DRILL_NAME_SLOTS,
  SPIKE_FORM_LABELS,
  drillKindOfSpikeForm,
  drillKindOfTab,
  withDrillNameBase,
  withDrillNameSlot,
  type Drill,
  type SpikeForm,
  type StatsTab,
} from "@/lib/domain/drill-stats";
import { formatNoteDate } from "@/lib/domain/notes";
import { buildTeamApiPath, buildTeamStatsPath } from "@/lib/domain/team";

type DrillCreateFormProps = {
  teamSlug: string;
  today: string;
  // いまのタブ。スパイクのタブではスパイクの、サーブ・ディグのタブではサーブ・ディグのメニューを作る(2026-11-06 から)。
  tab: StatsTab;
  // スパイクのタブで選んでいる数え方(2026-12-27 から)。
  spikeForm: SpikeForm;
};

// よく使うメニューの名前(タブごと。押すと名前の欄に入る。後ろに付いている枠(A・B・C・AB・BC・ABC)は残す)。
const NAME_SUGGESTIONS: Record<StatsTab, string[]> = {
  serve: ["サーブ練", "サーブレシーブ", "ゲーム"],
  dig: ["ディグ練", "スパレシ", "ゲーム"],
  spike: ["スパイク練習"],
  reception: ["レセプション"],
  serving: ["サーブ練"],
};

/** 集計するメニューを作る(スタッフ)。作ったら、そのメニューの数える画面へ移る。 */
export function DrillCreateForm({ teamSlug, today, tab, spikeForm }: DrillCreateFormProps) {
  const router = useRouter();
  // 見本は枠つき(例:サーブ練 AB)。枠を付けてほしいことが分かるように(2026-12-19 から)。
  const placeholder = `例:${withDrillNameSlot(NAME_SUGGESTIONS[tab][0], "AB")}`;
  const [date, setDate] = useState(today);
  const [name, setName] = useState("");
  // タブを替えたら名前だけ空にする(2026-12-21 から。前のタブの名前のまま、別の種類のメニューを作らないように)。
  // 日付は残す(過去の日の分をタブをまたいで入れるときに、今日に戻らないように)。
  const [nameTab, setNameTab] = useState(tab);
  if (nameTab !== tab) {
    setNameTab(tab);
    setName("");
  }
  const kind = tab === "spike" ? drillKindOfSpikeForm(spikeForm) : drillKindOfTab(tab);
  // スパイクは、日付が今日でなければ1度止めて知らせる(2026-12-27 から。前の日から開いたままの画面で作ると、
  // 別の日や月に入る。作ったあとは日付を変えられない)。確かめた日付を持っておき、もう一度押すと作る。
  const [checkedDate, setCheckedDate] = useState<string | null>(null);
  const askDate = checkedDate !== null && checkedDate === date;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function create() {
    const now = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });
    if (tab === "spike" && date !== now && !askDate) {
      setCheckedDate(date);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch(buildTeamApiPath("/api/portal/drill-stats", teamSlug), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ date, name, kind }),
      });
      const payload = (await response.json().catch(() => null)) as { drill?: Drill; error?: string } | null;
      if (!response.ok || !payload?.drill) {
        throw new Error(payload?.error ?? "作れませんでした。");
      }
      // サーブ・ディグは、このタブのスキルで数えはじめる。
      router.push(`${buildTeamStatsPath(teamSlug, payload.drill.id)}${kind === "serve_dig" ? `?skill=${tab}` : ""}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "作れませんでした。");
      setBusy(false);
    }
  }

  return (
    <div className="tp-card">
      <div className="tp-inputs">
        <div className="tp-field">
          <label htmlFor="drill-date">日付</label>
          <input id="drill-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        </div>
        <div className="tp-field">
          <label htmlFor="drill-name">メニューの名前</label>
          <input
            id="drill-name"
            maxLength={DRILL_NAME_MAX}
            placeholder={placeholder}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
      </div>
      <div className="tp-chips">
        {NAME_SUGGESTIONS[tab].map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            className="tp-chip-button"
            onClick={() => setName((current) => withDrillNameBase(current, suggestion))}
          >
            {suggestion}
          </button>
        ))}
      </div>
      {/* 名前の後ろに枠を付けるボタン。すでに付いていれば付け替える(withDrillNameSlot。決まりは DRILL_NAME_SLOTS)。 */}
      <div className="tp-chips tp-drill-slots" role="group" aria-label="枠">
        <span className="tp-label" aria-hidden="true">
          枠
        </span>
        {DRILL_NAME_SLOTS.map((slot) => (
          <button
            key={slot}
            type="button"
            className="tp-chip-button"
            onClick={() => setName((current) => withDrillNameSlot(current, slot))}
          >
            {slot}
          </button>
        ))}
      </div>
      {askDate && !busy ? (
        <p className="tp-message" role="status">
          日付が今日ではありません({formatNoteDate(date)})。このままでよければ、もう一度押してください。
        </p>
      ) : null}
      <div className="tp-actions">
        <button type="button" className="tp-button" disabled={busy || !name.trim() || !date} onClick={() => void create()}>
          {busy ? "作っています…" : tab === "spike" ? `${SPIKE_FORM_LABELS[spikeForm]}で数えはじめる` : "作って数えはじめる"}
        </button>
      </div>
      {error ? (
        <p className="tp-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
