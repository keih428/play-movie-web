import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import {
  SPLASH_COLORS,
  listSplashImages,
  parseSplashImageName,
  splashImageName,
  splashLockupSize,
} from "@/lib/domain/splash-screens";

// 起動画面の画像(決まりは lib/domain/splash-screens.ts)。
// iPhone は返すのが遅いと取り損ねるので、ビルドのときに全部描き置く。
export const dynamic = "force-static";
export const dynamicParams = false;
export function generateStaticParams() {
  return listSplashImages().map((image) => ({ name: splashImageName(image) }));
}

const WORDMARK = "UTVB";
const FONT_FAMILY = "Outfit";
const FONT_WEIGHT = 500;

// mark.png は public/logo-top.png のイチョウを切り出したもの。書体のライセンスは OFL.txt
const ASSET_DIR = join(process.cwd(), "assets/splash");

type Mark = { dataUrl: string; width: number; height: number };

let mark: Promise<Mark> | null = null;
function loadMark(): Promise<Mark> {
  mark ??= readFile(join(ASSET_DIR, "mark.png")).then((data) => ({
    dataUrl: `data:image/png;base64,${data.toString("base64")}`,
    // PNG の幅と高さは、先頭から 16〜23 バイト目(IHDR)にある
    width: data.readUInt32BE(16),
    height: data.readUInt32BE(20),
  }));
  return mark;
}

let font: Promise<Buffer> | null = null;
function loadFont(): Promise<Buffer> {
  font ??= readFile(join(ASSET_DIR, "Outfit-Medium.ttf"));
  return font;
}

export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const image = parseSplashImageName((await params).name);
  if (!image) {
    return new Response("Not found", { status: 404 });
  }
  const [markImage, fontData] = await Promise.all([loadMark(), loadFont()]);
  const size = splashLockupSize(image);
  const colors = SPLASH_COLORS[image.scheme];

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: colors.background,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: size.gap }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse の中は img しか使えない */}
          <img
            src={markImage.dataUrl}
            width={size.mark}
            height={Math.round((size.mark * markImage.height) / markImage.width)}
            alt=""
          />
          <div
            style={{
              display: "flex",
              fontFamily: FONT_FAMILY,
              fontSize: size.fontSize,
              fontWeight: FONT_WEIGHT,
              letterSpacing: "0.02em",
              lineHeight: 1,
              color: colors.text,
            }}
          >
            {WORDMARK}
          </div>
        </div>
      </div>
    ),
    {
      width: image.pixelWidth,
      height: image.pixelHeight,
      fonts: [{ name: FONT_FAMILY, data: fontData, weight: FONT_WEIGHT, style: "normal" }],
      // 名前に版が入っているので、長く置かせてよい
      headers: { "Cache-Control": "public, max-age=31536000, immutable, no-transform" },
    },
  );
}
