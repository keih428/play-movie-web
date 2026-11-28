import { describe, expect, it } from "vitest";
import { findAddedVideoLinks, formatVideoAddedMessage } from "@/lib/domain/video-notice";
import type { VideoLibraryNode } from "@/lib/domain/types";

const before: VideoLibraryNode[] = [
  {
    id: "folder-1",
    type: "folder",
    name: "試合動画",
    children: [{ id: "link-1", type: "link", name: "春リーグ 1戦目", url: "https://youtu.be/a" }],
  },
];

describe("findAddedVideoLinks", () => {
  it("増えたリンクだけを、フォルダの名前つきで返す", () => {
    const after: VideoLibraryNode[] = [
      {
        ...before[0],
        children: [
          ...(before[0].children ?? []),
          { id: "folder-2", type: "folder", name: "5月", children: [] },
          { id: "link-2", type: "link", name: "春リーグ 2戦目", url: " https://youtu.be/b " },
        ],
      },
      { id: "link-3", type: "link", name: "練習", url: "https://youtu.be/c" },
    ];
    expect(findAddedVideoLinks(before, after)).toEqual([
      { name: "春リーグ 2戦目", url: "https://youtu.be/b", folders: ["試合動画"] },
      { name: "練習", url: "https://youtu.be/c", folders: [] },
    ]);
  });

  it("名前を変えた・移したリンクと、フォルダだけの追加は流さない", () => {
    const after: VideoLibraryNode[] = [
      { id: "folder-1", type: "folder", name: "試合動画", children: [] },
      { id: "folder-3", type: "folder", name: "新しいフォルダ", children: [] },
      { id: "link-1", type: "link", name: "春リーグ 初戦", url: "https://youtu.be/a" },
    ];
    expect(findAddedVideoLinks(before, after)).toEqual([]);
  });
});

describe("formatVideoAddedMessage", () => {
  it("名前・フォルダ・動画とライブラリのリンクを並べる", () => {
    expect(
      formatVideoAddedMessage({
        name: "春リーグ 2戦目",
        url: "https://youtu.be/b",
        folders: ["試合動画", "5月"],
        libraryUrl: "https://utvb.vercel.app/t/utvb/videos",
      }),
    ).toBe(
      [
        "🎥 動画ライブラリに動画を追加しました:*春リーグ 2戦目*",
        "フォルダ:試合動画 / 5月",
        "動画を見る → https://youtu.be/b",
        "ライブラリ → https://utvb.vercel.app/t/utvb/videos",
      ].join("\n"),
    );
  });

  it("いちばん上のリンクは、フォルダの行を出さない", () => {
    expect(
      formatVideoAddedMessage({ name: "練習", url: "https://youtu.be/c", folders: [], libraryUrl: "https://x/videos" }),
    ).not.toContain("フォルダ");
  });
});
