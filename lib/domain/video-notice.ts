const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

/** 試合の日(日本時間)を「6/24(水)」の形に。読めなければ null。 */
export function formatMatchDay(iso: string | undefined): string | null {
  if (!iso) {
    return null;
  }
  const time = Date.parse(iso);
  if (Number.isNaN(time)) {
    return null;
  }
  const japan = new Date(time + 9 * 60 * 60 * 1000);
  return `${japan.getUTCMonth() + 1}/${japan.getUTCDate()}(${WEEKDAYS[japan.getUTCDay()]})`;
}

/**
 * 動画ライブラリに動画リンクを追加したときに、Slack の動画のチャンネルに流す文を生成。
 * 動画係が動画ライブラリに動画リンクを追加したとき。.vsmファイルとのリンク時には流さない。
 */
export function formatVideoAddedMessage(input: {
  name: string;
  url: string;
}): string {
  return [
    `動画ライブラリに動画を追加しました:*${input.name}*`,
    `動画を見る → ${input.url}`,
  ].join("\n");
}
