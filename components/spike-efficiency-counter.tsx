"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { SpikeEfficiencyTable } from "@/components/spike-efficiency-table";
import { useMinusOnce } from "@/components/use-minus-once";
import { MEMBER_POSITIONS, toTrainingGroup, type MemberPosition, type TrainingGroup } from "@/lib/domain/portal";
import { parseServeSetup, serveSetupOf, type ServeSetup } from "@/lib/domain/serve-stats";
import {
  SPIKE_EFFICIENCY_RESULTS,
  SPIKE_EFFICIENCY_RESULT_LABELS,
  addSpikeEfficiencyTally,
  emptySpikeEfficiencyTally,
  formatSpikeEfficiency,
  isDefaultSpiker,
  isSpikeSetDone,
  rankSpikeEfficiency,
  spikeEfficiencyAttempts,
  type SpikeEfficiencyCount,
  type SpikeEfficiencyResult,
  type SpikeEfficiencyTally,
} from "@/lib/domain/spike-efficiency-stats";
import { buildTeamApiPath } from "@/lib/domain/team";

type CounterPlayer = {
  id: string;
  displayName: string;
  position: MemberPosition | null;
  // 名簿の枠(A・B・C)。AB/C で組むのに使う。
  slot: string | null;
};

type SpikeEfficiencyCounterProps = {
  teamSlug: string;
  drillId: string;
  players: CounterPlayer[];
  initialCounts: SpikeEfficiencyCount[];
  // 打つ人(共有)。まだ選んでいなければ null。
  initialSetup: ServeSetup | null;
  initialSetupSavedAt: string | null;
  canRecord: boolean;
};

// undoOf:「戻す」で送る分が、どの1本を取り消すか。
type Tap = { id: number; memberId: string; result: SpikeEfficiencyResult; delta: 1 | -1; undoOf?: Tap };

// 送れなかった1本と、サーバーが返した理由(つながらなかったときは空)。
type Unsent = { tap: Tap; reason: string };

type Tallies = Record<string, SpikeEfficiencyTally>;

// 何ミリ秒ごとに、ほかの人が数えた分を取りにいくか(ほかの集計と同じ)。
const POLL_MS = 2000;
// 選手ごとに1本ずつ順番に送るので、返事が来ないまま次が止まらないように、ここであきらめる。
const SEND_TIMEOUT_MS = 10_000;
// 送れなかった知らせに並べる数。これより多ければ「ほか○本」にまとめる(押すマスが隠れないように)。
const UNSENT_SHOWN = 3;

const BUTTON_CLASS: Record<SpikeEfficiencyResult, string> = {
  kill: "tp-spike-kill",
  dug: "tp-spike-miss",
  miss: "tp-spike-miss tp-serve-miss",
};

const toTallies = (counts: SpikeEfficiencyCount[]): Tallies =>
  Object.fromEntries(counts.map(({ memberId, kill, dug, miss }) => [memberId, { kill, dug, miss }]));

/**
 * スパイク効果率の数える画面(2026-12-27 から)。1人1行で「決定」「拾われた」「ミス」の3つのボタン。
 * - 打つ人は、最初は OH・OP・MB。「✎ 人」でセッター・リベロも足せる。選び方はメニューごとに共有する
 * - 打ち終わりの本数(サイド10本・ミドル18本)ちょうどのとき「済」を出す。目安で、続けて数えられる
 * - 押した分は、選手ごとに1本ずつ順番に送る。送れなかった分は数にも「戻す」にも残さず、サーバーの数を取り直す
 *   (すぐに「戻す」を押しても、追い越して1本多く残らないように)
 * - 送れなかった知らせは、だれの何かを出し、「閉じる」を押すまで残す。返事だけが届かず数は入っていることもあるので、
 *   「もう一度押して」とは書かない(二重に数えないように)
 */
export function SpikeEfficiencyCounter({
  teamSlug,
  drillId,
  players,
  initialCounts,
  initialSetup,
  initialSetupSavedAt,
  canRecord,
}: SpikeEfficiencyCounterProps) {
  const apiPath = buildTeamApiPath(`/api/portal/drill-stats/${drillId}/spike-efficiency`, teamSlug);
  // サーバーにある数と、まだ送り終えていない分。画面には足した数を出す。
  const [saved, setSaved] = useState<Tallies>(() => toTallies(initialCounts));
  const [waiting, setWaiting] = useState<Tap[]>([]);
  const [setup, setSetup] = useState<ServeSetup>(() => initialSetup ?? defaultSetup(players, initialCounts));
  const setupSavedAt = useRef(initialSetupSavedAt);
  const [picking, setPicking] = useState(false);
  // 「入力」か「結果」(このメニューの表)か。数えない人(部員)は結果から。
  const [view, setView] = useState<"input" | "result">(canRecord ? "input" : "result");
  const [history, setHistory] = useState<Tap[]>([]);
  const { minus, toggleMinus, consumeMinus } = useMinusOnce();
  const [setupError, setSetupError] = useState("");
  const [unsent, setUnsent] = useState<Unsent[]>([]);
  const [online, setOnline] = useState(true);
  const [flash, setFlash] = useState<string | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nextTapId = useRef(1);
  // 選手ごとの、送る順番。
  const queues = useRef(new Map<string, Promise<void>>());
  const failed = useRef(new Set<number>());
  // 送っている途中の数と、送るたびに増やす番号。取ってきた数を使ってよいかの判断に使う。
  const sending = useRef(0);
  const mutations = useRef(0);
  const savingSetup = useRef(0);

  // まだ選んでいなければ、数える人には最初に「人を選ぶ」を開く。
  useEffect(() => {
    if (!initialSetup && canRecord) {
      setPicking(true);
    }
  }, [canRecord, initialSetup]);

  // ---- サーバーの数を取りにいく ----
  // memberId: 送れなかったとき、その選手の数だけを取り直す(ほかの選手の分は、まだ送っている途中かもしれない)。
  const load = useCallback(
    async (memberId?: string) => {
      const startedAt = mutations.current;
      try {
        const response = await fetch(apiPath, { cache: "no-store", signal: AbortSignal.timeout(SEND_TIMEOUT_MS) });
        if (!response.ok) {
          throw new Error();
        }
        const payload = (await response.json()) as {
          counts?: SpikeEfficiencyCount[];
          setup?: unknown;
          setupSavedAt?: string | null;
        };
        setOnline(true);
        if (Array.isArray(payload.counts)) {
          const remote = toTallies(payload.counts);
          if (memberId) {
            setSaved((previous) => ({ ...previous, [memberId]: remote[memberId] ?? emptySpikeEfficiencyTally() }));
          } else if (mutations.current === startedAt && sending.current === 0) {
            setSaved(remote);
          }
        }
        const remoteSetup = parseServeSetup(payload.setup);
        // 手元より新しいときだけ使う。保存する前に頼んだ返事があとから届いても、外した人が戻って見えないように。
        // (どちらもデータベースの時刻を toISOString() にしたものなので、文字のまま比べられる)
        const isNewer = !!payload.setupSavedAt && (!setupSavedAt.current || payload.setupSavedAt > setupSavedAt.current);
        if (remoteSetup && savingSetup.current === 0 && payload.setupSavedAt && isNewer) {
          setupSavedAt.current = payload.setupSavedAt;
          setSetup(remoteSetup);
        }
      } catch {
        setOnline(false);
      }
    },
    [apiPath],
  );

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    const tick = async () => {
      if (document.visibilityState === "visible") {
        await load();
      }
      if (!stopped) {
        timer = setTimeout(tick, POLL_MS);
      }
    };
    timer = setTimeout(tick, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void load();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      if (timer) {
        clearTimeout(timer);
      }
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  async function saveSetup(next: ServeSetup) {
    setSetup(next);
    savingSetup.current += 1;
    try {
      const response = await fetch(apiPath, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(next),
      });
      const payload = (await response.json().catch(() => null)) as { setupSavedAt?: string } | null;
      if (!response.ok || !payload?.setupSavedAt) {
        throw new Error();
      }
      setupSavedAt.current = payload.setupSavedAt;
      setSetupError("");
    } catch {
      setSetupError("打つ人を保存できませんでした。もう一度選んでください。");
    } finally {
      savingSetup.current -= 1;
    }
  }

  // ---- 数える ----
  function send(tap: Tap) {
    mutations.current += 1;
    sending.current += 1;
    setWaiting((previous) => [...previous, tap]);
    const before = queues.current.get(tap.memberId) ?? Promise.resolve();
    queues.current.set(
      tap.memberId,
      before.then(() => sendOne(tap)),
    );
  }

  async function sendOne(tap: Tap) {
    // 取り消す1本が送れていなければ、サーバーにはないので、取り消しも送らない。
    const skip = tap.undoOf !== undefined && failed.current.has(tap.undoOf.id);
    let reason = "";
    let tally: SpikeEfficiencyTally | null = null;
    if (!skip) {
      try {
        const response = await fetch(apiPath, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ memberId: tap.memberId, result: tap.result, delta: tap.delta }),
          signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
        });
        const payload = (await response.json().catch(() => null)) as
          | (Partial<SpikeEfficiencyCount> & { error?: string })
          | null;
        if (response.ok && payload && SPIKE_EFFICIENCY_RESULTS.every((result) => typeof payload[result] === "number")) {
          tally = { kill: payload.kill!, dug: payload.dug!, miss: payload.miss! };
        } else {
          reason = payload?.error ?? "";
        }
      } catch {
        // つながらない・返事が来ない。下の「送れなかった」と同じ扱い。
      }
    }
    if (tally) {
      const next = tally;
      setSaved((previous) => ({ ...previous, [tap.memberId]: next }));
    } else if (!skip) {
      failed.current.add(tap.id);
      const { undoOf } = tap;
      setHistory((previous) => (undoOf ? [...previous, undoOf] : previous.filter((entry) => entry.id !== tap.id)));
      setUnsent((previous) => [...previous, { tap, reason }]);
      // 返事だけが届かず、数は入っていることもあるので、取り直して合わせる。
      await load(tap.memberId);
    }
    setWaiting((previous) => previous.filter((entry) => entry.id !== tap.id));
    sending.current -= 1;
    mutations.current += 1;
  }

  function feedback(key: string) {
    setFlash(key);
    if (flashTimer.current) {
      clearTimeout(flashTimer.current);
    }
    flashTimer.current = setTimeout(() => setFlash(null), 220);
    try {
      navigator.vibrate?.(12);
    } catch {
      // 震わせられない端末(iPhone など)では、光るだけ。
    }
  }

  const counts = waiting.reduce<Tallies>(
    (all, tap) => ({
      ...all,
      [tap.memberId]: addSpikeEfficiencyTally(all[tap.memberId] ?? emptySpikeEfficiencyTally(), {
        ...emptySpikeEfficiencyTally(),
        [tap.result]: tap.delta,
      }),
    }),
    saved,
  );
  const tallyOf = (id: string) => counts[id] ?? emptySpikeEfficiencyTally();

  function press(memberId: string, result: SpikeEfficiencyResult) {
    const delta: 1 | -1 = consumeMinus() ? -1 : 1;
    if (delta === -1 && tallyOf(memberId)[result] === 0) {
      return;
    }
    const tap: Tap = { id: nextTapId.current++, memberId, result, delta };
    feedback(`${memberId}|${result}`);
    setHistory((previous) => [...previous, tap]);
    send(tap);
  }

  function undo() {
    const last = history[history.length - 1];
    if (!last) {
      return;
    }
    setHistory((previous) => previous.slice(0, -1));
    feedback(`${last.memberId}|${last.result}`);
    send({ ...last, id: nextTapId.current++, delta: last.delta === 1 ? -1 : 1, undoOf: last });
  }

  // ---- 人を選ぶ ----
  function chooseGroup(group: TrainingGroup | "all") {
    void saveSetup(
      serveSetupOf(
        players.filter(
          (player) => isDefaultSpiker(player.position) && (group === "all" || toTrainingGroup(player.slot) === group),
        ),
      ),
    );
  }
  function toggleSpiker(id: string, join: boolean) {
    const teams = { ...setup.teams };
    if (join) {
      teams[id] = "first";
    } else {
      delete teams[id];
    }
    void saveSetup({ teams });
  }
  function closePicker() {
    setPicking(false);
    // まだだれも保存していなければ、最初に自動で選んだ人を保存して、ほかの人とそろえる。
    if (!setupSavedAt.current && canRecord) {
      void saveSetup(setup);
    }
  }

  const byId = new Map(players.map((player) => [player.id, player]));
  const nameOf = (id: string) => byId.get(id)?.displayName ?? "(名簿にいない人)";
  const shown = sortByPosition(players.filter((player) => setup.teams[player.id]));
  const out = sortByPosition(players.filter((player) => !setup.teams[player.id]));
  const lastTap = history[history.length - 1];
  const unsentText = unsent.length ? describeUnsent(unsent, nameOf) : "";
  // 結果は、打つ人から外した人も、数があれば出す。このメニューだけなので規定の打数はなし。
  const ranked = rankSpikeEfficiency(
    Object.entries(counts).map(([memberId, tally]) => ({ memberId, ...tally })),
    1,
  );
  const rankedIds = new Set(ranked.map((row) => row.memberId));
  const notYet = shown.filter((player) => !rankedIds.has(player.id)).map((player) => player.id);
  const total = ranked.reduce<SpikeEfficiencyTally>(addSpikeEfficiencyTally, emptySpikeEfficiencyTally());

  return (
    <div
      className={[
        "tp-counter tp-spike",
        canRecord ? "tp-counter-recording" : "",
        unsentText || setupError ? "tp-efficiency-alerting" : "",
      ].join(" ")}
    >
      <div className="tp-counter-top">
        <div className="tp-seg tp-counter-views" role="group" aria-label="入力・結果">
          {(["input", "result"] as const).map((entry) => (
            <button key={entry} type="button" aria-pressed={entry === view} onClick={() => setView(entry)}>
              {entry === "input" ? "入力" : "結果"}
            </button>
          ))}
        </div>
        {view === "input" ? (
          <div className="tp-counter-filters">
            <span className="tp-small tp-muted">{shown.length}人</span>
            {canRecord ? (
              <button type="button" className="tp-spike-edit" onClick={() => setPicking(true)}>
                ✎ 人
              </button>
            ) : null}
          </div>
        ) : null}
        <p className="tp-spike-round" aria-live="polite">
          <span className="tp-small tp-muted">リバウンドは続ける・ブロックはミス</span>
          <span className={online ? "tp-spike-sync" : "tp-spike-sync tp-spike-sync-off"}>
            {!online ? "○ つながっていません" : waiting.length ? `● 送信中 ${waiting.length}本` : "● 反映中"}
          </span>
        </p>
      </div>

      {view === "result" ? (
        ranked.length === 0 && notYet.length === 0 ? (
          <p className="tp-muted">このメニューの記録はまだありません。</p>
        ) : (
          <SpikeEfficiencyTable rows={ranked} nameOf={nameOf} waiting={notYet} />
        )
      ) : (
        <div className="tp-spike-list">
          {shown.map((player) => {
            const tally = tallyOf(player.id);
            const attempts = spikeEfficiencyAttempts(tally);
            const done = isSpikeSetDone(player.position, attempts);
            return (
              <div key={player.id} className="tp-spike-row tp-efficiency-row">
                <span className="tp-counter-name">
                  <b>{player.displayName}</b>
                  <small>
                    {player.position} {formatSpikeEfficiency(tally)}
                  </small>
                </span>
                <span className={done ? "tp-efficiency-count tp-efficiency-done" : "tp-efficiency-count"}>
                  <b>{attempts}</b>
                  <small>{done ? "本 済" : "本"}</small>
                </span>
                {SPIKE_EFFICIENCY_RESULTS.map((result) => (
                  <button
                    key={result}
                    type="button"
                    className={[BUTTON_CLASS[result], flash === `${player.id}|${result}` ? "tp-counter-flash" : ""].join(" ")}
                    disabled={!canRecord || (minus && tally[result] === 0)}
                    aria-label={`${player.displayName} ${SPIKE_EFFICIENCY_RESULT_LABELS[result]}:${tally[result]}本`}
                    onClick={() => press(player.id, result)}
                  >
                    <b>{tally[result]}</b>
                    <small>{SPIKE_EFFICIENCY_RESULT_LABELS[result]}</small>
                  </button>
                ))}
              </div>
            );
          })}
          {shown.length === 0 ? (
            <p className="tp-muted">
              打つ人がいません。{canRecord ? "「✎ 人」から選んでください。" : ""}
            </p>
          ) : null}
        </div>
      )}

      {view === "input" ? (
        <div className="tp-counter-dock tp-spike-dock">
          {setupError ? (
            <p className="tp-error tp-efficiency-error" role="alert">
              {setupError}
            </p>
          ) : null}
          {unsentText ? (
            <div className="tp-error tp-efficiency-error" role="alert">
              <span>{unsentText}</span>
              <button type="button" onClick={() => setUnsent([])}>
                閉じる
              </button>
            </div>
          ) : null}
          {canRecord ? (
            <button type="button" className="tp-counter-undo" disabled={!lastTap} onClick={undo}>
              ↶ 戻す
            </button>
          ) : null}
          <div className="tp-spike-battle" aria-live="polite">
            <div>
              <span>
                全体 {spikeEfficiencyAttempts(total)}本 <small>{formatSpikeEfficiency(total)}</small>
              </span>
            </div>
            <small className="tp-muted">
              {minus
                ? "減らすマスを押してください(1回だけ)"
                : lastTap
                  ? `自分の最後:${nameOf(lastTap.memberId)} ${SPIKE_EFFICIENCY_RESULT_LABELS[lastTap.result]}${lastTap.delta === -1 ? " −1" : ""}`
                  : "効果率 =(決定 − ミス)÷ 打数"}
            </small>
          </div>
          {canRecord ? (
            <button
              type="button"
              className="tp-counter-minus"
              aria-pressed={minus}
              aria-label="次に押したマスを1減らす"
              onClick={toggleMinus}
            >
              −1
            </button>
          ) : null}
        </div>
      ) : null}

      {picking ? <button type="button" className="tp-counter-backdrop" aria-label="閉じる" onClick={closePicker} /> : null}
      {picking ? (
        <div className="tp-card tp-counter-picker" role="dialog" aria-label="打つ人">
          <div className="tp-counter-picker-head">
            <b>打つ人を選ぶ</b>
            <span className="tp-counter-positions" role="group" aria-label="まとめて選ぶ">
              {(["AB", "C", "all"] as const).map((entry) => (
                <button key={entry} type="button" onClick={() => chooseGroup(entry)}>
                  {entry === "all" ? "全員" : entry} で組む
                </button>
              ))}
            </span>
            <p className="tp-small tp-muted">
              まとめて選ぶと OH・OP・MB が入ります。× で外し、下の「出ない人」を押すと足せます。選んだ人は、このメニューを数えている全員で共有します。
            </p>
          </div>
          <div className="tp-counter-picker-section">
            <p className="tp-small tp-muted">打つ人・{shown.length}人</p>
            <div className="tp-half-out">
              {shown.map((player) => (
                <PickerItem key={player.id} player={player}>
                  <button type="button" aria-label={`${player.displayName} を出ない人へ`} onClick={() => toggleSpiker(player.id, false)}>
                    ×
                  </button>
                </PickerItem>
              ))}
            </div>
          </div>
          {out.length > 0 ? (
            <div className="tp-counter-picker-section">
              <p className="tp-small tp-muted">出ない人・{out.length}人(押すと入る)</p>
              <div className="tp-half-out">
                {out.map((player) => (
                  <PickerItem key={player.id} player={player}>
                    <button type="button" aria-label={`${player.displayName} を打つ人へ`} onClick={() => toggleSpiker(player.id, true)}>
                      ＋
                    </button>
                  </PickerItem>
                ))}
              </div>
            </div>
          ) : null}
          <div className="tp-actions">
            <button type="button" className="tp-button" onClick={closePicker}>
              閉じる
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** 送れなかった知らせの文。例:「1青木の「決定」、2池田の「ミス」を送れませんでした。本数を確かめてください。」 */
function describeUnsent(unsent: Unsent[], nameOf: (id: string) => string): string {
  const labels = unsent.map(({ tap }) => {
    const action = tap.undoOf ? "を戻す操作" : tap.delta === -1 ? "の −1" : "";
    return `${nameOf(tap.memberId)}の「${SPIKE_EFFICIENCY_RESULT_LABELS[tap.result]}」${action}`;
  });
  const rest = labels.length - UNSENT_SHOWN;
  const list = labels.slice(0, UNSENT_SHOWN).join("、") + (rest > 0 ? ` ほか${rest}本` : "");
  const reason = unsent[unsent.length - 1].reason;
  return `${list}を送れませんでした。${reason}本数を確かめてください。`;
}

function sortByPosition(players: CounterPlayer[]): CounterPlayer[] {
  const order = (player: CounterPlayer) =>
    player.position ? MEMBER_POSITIONS.indexOf(player.position) : MEMBER_POSITIONS.length;
  return [...players].sort((a, b) => order(a) - order(b));
}

function PickerItem({ player, children }: { player: CounterPlayer; children: ReactNode }) {
  return (
    <div className="tp-half-item">
      <span>
        <b>{player.displayName}</b>
        <small>
          {player.position} ・ {player.slot ?? "枠なし"}
        </small>
      </span>
      <span className="tp-half-buttons">{children}</span>
    </div>
  );
}

/** まだ選んでいないとき:数えた人がいればその人たちを、いなければ OH・OP・MB を入れる。 */
function defaultSetup(players: CounterPlayer[], counts: SpikeEfficiencyCount[]): ServeSetup {
  const counted = new Set(counts.map((entry) => entry.memberId));
  return serveSetupOf(
    players.filter((player) => (counted.size ? counted.has(player.id) : isDefaultSpiker(player.position))),
  );
}
