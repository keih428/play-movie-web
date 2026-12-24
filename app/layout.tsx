import type { Metadata, Viewport } from "next";
import { PullToRefresh } from "@/components/pull-to-refresh";
import { SiteHeaderNav } from "@/components/site-header-nav";
import { SplashStartup } from "@/components/splash-startup";
import { getUnreadCounts } from "@/lib/server/portal-note-store";
import { canRecordDrillStats } from "@/lib/domain/drill-stats";
import { getMember } from "@/lib/server/portal-member-store";
import { getSession } from "@/lib/server/portal-session";
import { SPLASH_SCHEME_COOKIE, splashSchemeFromCookie } from "@/lib/domain/splash-screens";
import { cookies } from "next/headers";
import "./globals.css";

export const metadata: Metadata = {
  title: "バレーボール 試合ビューア",
  description: "VolleyStation の試合データと動画を同期する分析アプリ",
  appleWebApp: {
    capable: true,
    title: "東大バレー部",
    statusBarStyle: "default",
  },
  // Next.js 15 は apple- の付かないほうしか出さないが、古い iOS はこちらがないと起動画面を出さない
  other: { "apple-mobile-web-app-capable": "yes" },
};

export const viewport: Viewport = {
  colorScheme: "light dark",
};

// 配布版(トレーニング計画)と同じ文字。日本語の書体はビルドに取り込むと数百ファイルになるので、
// Google Fonts から、表示に要る分だけをブラウザに読ませる。
const FONT_STYLESHEET =
  "https://fonts.googleapis.com/css2?family=Dela+Gothic+One&family=Zen+Kaku+Gothic+New:wght@400;500;700;900&family=IBM+Plex+Mono:wght@500;600&family=Shippori+Mincho+B1:wght@600;800&family=Noto+Serif:ital,wght@0,400;0,700;1,400&display=swap";

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await getSession();
  const splashScheme = splashSchemeFromCookie((await cookies()).get(SPLASH_SCHEME_COOKIE)?.value);
  // 上のバーの「ノート」に、新着のコメントの数を出す。ログインしていなければ、データベースには触らない。
  let unreadNotes = 0;
  // スタッフは、上のバーの「トレ録」が「集計」になる(2026-11-06 から。ホームの下まで行かずに済むように。2026-11-08 にマネージャー・アナリストからスタッフ全員に)。
  let showStats = false;
  if (session) {
    try {
      const member = await getMember(session.memberId);
      showStats = member ? canRecordDrillStats({ position: member.position, isSystemAdmin: false }) : false;
    } catch (error) {
      console.error("[layout] member", error);
    }
    try {
      unreadNotes = Object.values(await getUnreadCounts(session.memberId)).reduce((total, count) => total + count, 0);
    } catch (error) {
      console.error("[layout] unread notes", error);
    }
  }

  return (
    <html lang="ja" suppressHydrationWarning>
      <body>
        <SplashStartup scheme={splashScheme} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="stylesheet" href={FONT_STYLESHEET} precedence="default" />
        <SiteHeaderNav
          portalUser={session ? { name: session.name, teamSlug: session.teamSlug, showStats } : null}
          unreadNotes={unreadNotes}
        />
        <PullToRefresh />
        {children}
      </body>
    </html>
  );
}
