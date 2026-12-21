// ホーム画面から開いたときの起動画面(iPhone・iPad)。
// iOS の動き(2026-12-21 に実機で確かめた):
// - 画面の大きさが media とぴったり合う画像しか出さない。新しい機種が出たら SPLASH_DEVICES に足す
// - 「ホーム画面に追加」のときに合う画像を1枚取って media ごとしまい、開くたびに media を確かめる。そのため media に
//   配色を入れると、追加したあとで配色を変えた人には出ない。配色はクッキーで決め、追加したときの配色のままにする
// - 見た目を変えたら SPLASH_VERSION を上げる(iPhone に前の画像を使わせないため)

export type SplashScheme = "light" | "dark";

/** app/globals.css の --bg・--text と同じ値(next/og は CSS の変数を読めない)。 */
export const SPLASH_COLORS: Record<SplashScheme, { background: string; text: string }> = {
  light: { background: "#f1f3f6", text: "#17202a" },
  dark: { background: "#0f141a", text: "#e6ebf1" },
};

export type SplashDevice = {
  /** 縦向きの幅・高さ(CSS の px) */
  width: number;
  height: number;
  /** 1px あたりの画素の数 */
  ratio: number;
};

/** iPhone・iPad の画面の大きさ(縦向き)。pwa-asset-generator の apple-fallback-data.json と同じ(2026-12 時点)。 */
export const SPLASH_DEVICES: readonly SplashDevice[] = [
  // iPhone
  { width: 320, height: 568, ratio: 2 }, // SE(第1世代)
  { width: 375, height: 667, ratio: 2 }, // SE(第2・3世代)、8
  { width: 360, height: 780, ratio: 3 }, // 12 mini、13 mini
  { width: 375, height: 812, ratio: 3 }, // X、XS、11 Pro
  { width: 390, height: 844, ratio: 3 }, // 13、14、16e
  { width: 393, height: 852, ratio: 3 }, // 15、16
  { width: 402, height: 874, ratio: 3 }, // 16 Pro、17、17 Pro
  { width: 414, height: 736, ratio: 3 }, // 8 Plus
  { width: 414, height: 896, ratio: 2 }, // XR、11
  { width: 414, height: 896, ratio: 3 }, // XS Max、11 Pro Max
  { width: 420, height: 912, ratio: 3 }, // Air
  { width: 428, height: 926, ratio: 3 }, // 13 Pro Max、14 Plus
  { width: 430, height: 932, ratio: 3 }, // 15 Pro Max、16 Plus
  { width: 440, height: 956, ratio: 3 }, // 16 Pro Max、17 Pro Max
  // iPad
  { width: 744, height: 1133, ratio: 2 }, // mini(8.3 インチ)
  { width: 768, height: 1024, ratio: 2 }, // 9.7 インチ、mini(7.9 インチ)
  { width: 810, height: 1080, ratio: 2 }, // 10.2 インチ
  { width: 820, height: 1180, ratio: 2 }, // Air 11 インチ、iPad 11 インチ
  { width: 834, height: 1112, ratio: 2 }, // Pro・Air 10.5 インチ
  { width: 834, height: 1194, ratio: 2 }, // Pro 11 インチ(第1〜4世代)
  { width: 834, height: 1210, ratio: 2 }, // Pro 11 インチ(M4 から)
  { width: 1024, height: 1366, ratio: 2 }, // Pro 12.9 インチ、Air 13 インチ
  { width: 1032, height: 1376, ratio: 2 }, // Pro 13 インチ
];

/** 描く画像 1 枚の指定。幅・高さは画素の数(横向きなら幅のほうが大きい)。 */
export type SplashImage = {
  pixelWidth: number;
  pixelHeight: number;
  ratio: number;
  scheme: SplashScheme;
};

export const SPLASH_VERSION = 6;

/** 例:1206x2622-dark-v6.png */
export function splashImageName(image: Pick<SplashImage, "pixelWidth" | "pixelHeight" | "scheme">): string {
  return `${image.pixelWidth}x${image.pixelHeight}-${image.scheme}-v${SPLASH_VERSION}.png`;
}

/** 描く画像すべて(機種 × 縦横 × 配色)。 */
export function listSplashImages(): SplashImage[] {
  const images: SplashImage[] = [];
  for (const scheme of ["light", "dark"] as const) {
    for (const device of SPLASH_DEVICES) {
      const short = device.width * device.ratio;
      const long = device.height * device.ratio;
      images.push({ pixelWidth: short, pixelHeight: long, ratio: device.ratio, scheme });
      images.push({ pixelWidth: long, pixelHeight: short, ratio: device.ratio, scheme });
    }
  }
  return images;
}

/** 一覧にない名前は null。 */
export function parseSplashImageName(name: string): SplashImage | null {
  return listSplashImages().find((image) => splashImageName(image) === name) ?? null;
}

export const SPLASH_SCHEME_COOKIE = "splash-scheme";

export function splashSchemeFromCookie(value: string | undefined): SplashScheme {
  return value === "dark" ? "dark" : "light";
}

/** <link rel="apple-touch-startup-image"> に並べる一覧(機種 × 縦横)。 */
export function buildSplashStartupImages(scheme: SplashScheme, basePath = "/splash"): { url: string; media: string }[] {
  const images: { url: string; media: string }[] = [];
  for (const device of SPLASH_DEVICES) {
    const short = device.width * device.ratio;
    const long = device.height * device.ratio;
    for (const orientation of ["portrait", "landscape"] as const) {
      const portrait = orientation === "portrait";
      images.push({
        url: `${basePath}/${splashImageName({
          pixelWidth: portrait ? short : long,
          pixelHeight: portrait ? long : short,
          scheme,
        })}`,
        media:
          `(device-width: ${device.width}px) and (device-height: ${device.height}px)` +
          ` and (-webkit-device-pixel-ratio: ${device.ratio}) and (orientation: ${orientation})`,
      });
    }
  }
  return images;
}

/** 印と「UTVB」の大きさ(画素)。見た目の大きさを機種によらずそろえ、iPad だけ大きく。 */
export function splashLockupSize(image: Pick<SplashImage, "pixelWidth" | "pixelHeight" | "ratio">): {
  mark: number;
  fontSize: number;
  gap: number;
} {
  const shortSide = Math.min(image.pixelWidth, image.pixelHeight) / image.ratio;
  const mark = shortSide >= 700 ? 72 : 56;
  return {
    mark: Math.round(mark * image.ratio),
    fontSize: Math.round(mark * image.ratio),
    gap: Math.round(mark * 0.32 * image.ratio),
  };
}
