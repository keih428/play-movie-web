import { NextRequest, NextResponse } from "next/server";
import { getVideoLibrary, saveVideoLibrary } from "@/lib/server/app-settings-store";
import { isPortalTeam } from "@/lib/domain/portal";
import { buildTeamVideosPath } from "@/lib/domain/team";
import type { VideoLibraryNode } from "@/lib/domain/types";
import { findAddedVideoLinks, formatVideoAddedMessage } from "@/lib/domain/video-notice";
import { getBaseUrl, postToVideoChannel } from "@/lib/server/portal-slack";

export async function GET(request: NextRequest) {
  const teamSlug = request.nextUrl.searchParams.get("team") ?? undefined;
  const library = await getVideoLibrary(teamSlug ?? undefined);
  console.log("[api/video-library] GET", {
    teamSlug: teamSlug ?? null,
    rootCount: library.root.length,
    updatedAt: library.updatedAt,
  });
  return NextResponse.json({ library });
}

export async function PUT(request: NextRequest) {
  try {
    const teamSlug = request.nextUrl.searchParams.get("team") ?? undefined;
    const payload = (await request.json()) as {
      root?: VideoLibraryNode[];
    };

    if (!Array.isArray(payload.root)) {
      return NextResponse.json({ error: "root is required" }, { status: 400 });
    }

    const previous = await getVideoLibrary(teamSlug);
    const library = await saveVideoLibrary({ root: payload.root }, teamSlug);
    console.log("[api/video-library] PUT", {
      teamSlug: teamSlug ?? null,
      rootCount: library.root.length,
      updatedAt: library.updatedAt,
    });

    // 部の動画ライブラリに増えた動画リンクは、Slack の動画のチャンネルに流す(2026-11-28 から)。
    // 保存できたあとにだけ流す。流せなくても保存は止めない。
    if (teamSlug && isPortalTeam(teamSlug)) {
      const libraryUrl = `${getBaseUrl(request)}${buildTeamVideosPath(teamSlug)}`;
      for (const link of findAddedVideoLinks(previous.root, library.root)) {
        const slack = await postToVideoChannel(formatVideoAddedMessage({ ...link, libraryUrl }));
        if (!slack.ok) {
          console.log("[api/video-library] video channel", slack.detail);
        }
      }
    }
    return NextResponse.json({ library });
  } catch (error) {
    console.error("video-library PUT failed", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "ライブラリの保存に失敗しました",
      },
      { status: 500 },
    );
  }
}
