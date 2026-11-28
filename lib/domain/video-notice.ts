import type { VideoLibraryNode } from "@/lib/domain/types";

export type AddedVideoLink = {
  name: string;
  url: string;
  /** 入っているフォルダの名前(上から順)。いちばん上なら空 */
  folders: string[];
};

/**
 * 保存の前と後のライブラリを比べて、新しく増えた動画リンクを返す(id で見分ける)。
 * 名前を変えた・フォルダを移したリンクは id が同じなので、増えたことにしない。
 */
export function findAddedVideoLinks(
  before: VideoLibraryNode[],
  after: VideoLibraryNode[],
): AddedVideoLink[] {
  const knownIds = new Set<string>();
  const collectIds = (nodes: VideoLibraryNode[]) => {
    for (const node of nodes) {
      knownIds.add(node.id);
      collectIds(node.children ?? []);
    }
  };
  collectIds(before);

  const walk = (nodes: VideoLibraryNode[], folders: string[]): AddedVideoLink[] =>
    nodes.flatMap((node) => {
      if (node.type === "link") {
        const url = node.url?.trim();
        return !knownIds.has(node.id) && url ? [{ name: node.name, url, folders }] : [];
      }
      return walk(node.children ?? [], [...folders, node.name]);
    });
  return walk(after, []);
}

/**
 * 動画ライブラリに動画リンクを追加したときに、Slack の動画のチャンネルに流す文(2026-11-28 から)。
 * 動画係がライブラリに動画リンクを追加したとき。.vsm と結び付けて試合を登録したときは、試合のチャンネルに流れる(match-notice)。
 */
export function formatVideoAddedMessage(input: AddedVideoLink & { libraryUrl: string }): string {
  return [
    `🎥 動画ライブラリに動画を追加しました:*${input.name}*`,
    ...(input.folders.length > 0 ? [`フォルダ:${input.folders.join(" / ")}`] : []),
    `動画を見る → ${input.url}`,
    `ライブラリ → ${input.libraryUrl}`,
  ].join("\n");
}
