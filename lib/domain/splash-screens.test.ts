import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  SPLASH_COLORS,
  SPLASH_DEVICES,
  SPLASH_VERSION,
  buildSplashStartupImages,
  listSplashImages,
  parseSplashImageName,
  splashImageName,
  splashLockupSize,
  splashSchemeFromCookie,
} from "@/lib/domain/splash-screens";

describe("起動画面", () => {
  it("機種 × 縦横の数だけ並べ、URL は重ならない", () => {
    const images = buildSplashStartupImages("light");
    expect(images).toHaveLength(SPLASH_DEVICES.length * 2);
    expect(new Set(images.map((image) => image.url)).size).toBe(images.length);
  });

  it("URL は配色と版で分け、media には配色を入れない", () => {
    expect(buildSplashStartupImages("dark")).toContainEqual({
      url: `/splash/1206x2622-dark-v${SPLASH_VERSION}.png`,
      media:
        "(device-width: 402px) and (device-height: 874px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)",
    });
    expect(buildSplashStartupImages("light")).toContainEqual({
      url: `/splash/2752x2064-light-v${SPLASH_VERSION}.png`,
      media:
        "(device-width: 1032px) and (device-height: 1376px) and (-webkit-device-pixel-ratio: 2) and (orientation: landscape)",
    });
    for (const scheme of ["light", "dark"] as const) {
      for (const image of buildSplashStartupImages(scheme)) {
        expect(image.media).not.toContain("prefers-color-scheme");
      }
    }
  });

  it("並べた URL はどれも、描き置く画像の中にある", () => {
    const names = new Set(listSplashImages().map((image) => splashImageName(image)));
    expect(names.size).toBe(SPLASH_DEVICES.length * 2 * 2);
    for (const scheme of ["light", "dark"] as const) {
      for (const { url } of buildSplashStartupImages(scheme)) {
        const name = url.replace("/splash/", "");
        expect(names.has(name)).toBe(true);
        expect(parseSplashImageName(name)?.scheme).toBe(scheme);
      }
    }
  });

  it("media は機種 × 縦横で重ならない(iOS は合う <link> のうち最後の1つを選ぶので、重なると前の機種が隠れる)", () => {
    const media = buildSplashStartupImages("light").map((image) => image.media);
    expect(new Set(media).size).toBe(media.length);
  });

  it("色はサイトの地の色・文字の色(globals.css の --bg・--text、明るい配色・暗い配色の順)と同じ", () => {
    const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
    const values = (name: string) => [...css.matchAll(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`, "g"))].map((m) => m[1]);
    expect(values("--bg").slice(0, 2)).toEqual([SPLASH_COLORS.light.background, SPLASH_COLORS.dark.background]);
    expect(values("--text").slice(0, 2)).toEqual([SPLASH_COLORS.light.text, SPLASH_COLORS.dark.text]);
  });

  it("配色はクッキーで決め、読めなければ明るい配色", () => {
    expect(splashSchemeFromCookie("dark")).toBe("dark");
    expect(splashSchemeFromCookie("light")).toBe("light");
    expect(splashSchemeFromCookie(undefined)).toBe("light");
    expect(splashSchemeFromCookie("blue")).toBe("light");
  });

  it("一覧にない大きさ・前の版・形の違う名前は読まない", () => {
    expect(parseSplashImageName(`1206x2622-dark-v${SPLASH_VERSION}.png`)).toEqual({
      pixelWidth: 1206,
      pixelHeight: 2622,
      ratio: 3,
      scheme: "dark",
    });
    expect(parseSplashImageName(`1000x2000-dark-v${SPLASH_VERSION}.png`)).toBeNull();
    expect(parseSplashImageName(`1206x2622-dark-v${SPLASH_VERSION - 1}.png`)).toBeNull();
    expect(parseSplashImageName("1206x2622-dark.png")).toBeNull();
    expect(parseSplashImageName(`1206x2622-blue-v${SPLASH_VERSION}.png`)).toBeNull();
    expect(parseSplashImageName(`../1206x2622-dark-v${SPLASH_VERSION}.png`)).toBeNull();
  });

  it("印と文字は、見た目の大きさを機種によらずそろえ、iPad だけ大きく", () => {
    expect(splashLockupSize({ pixelWidth: 1206, pixelHeight: 2622, ratio: 3 })).toEqual({
      mark: 168,
      fontSize: 168,
      gap: 54,
    });
    expect(splashLockupSize({ pixelWidth: 2622, pixelHeight: 1206, ratio: 3 })).toEqual(
      splashLockupSize({ pixelWidth: 1206, pixelHeight: 2622, ratio: 3 }),
    );
    expect(splashLockupSize({ pixelWidth: 750, pixelHeight: 1334, ratio: 2 }).mark).toBe(112);
    expect(splashLockupSize({ pixelWidth: 2064, pixelHeight: 2752, ratio: 2 }).mark).toBe(144);
  });
});
