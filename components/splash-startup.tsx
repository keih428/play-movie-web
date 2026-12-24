import { SPLASH_SCHEME_COOKIE, buildSplashStartupImages, type SplashScheme } from "@/lib/domain/splash-screens";

// 起動画面の <link> と、端末の配色をクッキーに残すスクリプト(決まりは lib/domain/splash-screens.ts)。
// generateMetadata から出すと <head> に入らないので、ここで直に書く。
export function SplashStartup({ scheme }: { scheme: SplashScheme }) {
  const script = `(function () {
  var query = window.matchMedia("(prefers-color-scheme: dark)");
  function save() {
    document.cookie = ${JSON.stringify(SPLASH_SCHEME_COOKIE)} + "=" + (query.matches ? "dark" : "light") + "; path=/; max-age=31536000; samesite=lax";
  }
  save();
  query.addEventListener("change", save);
  document.addEventListener("visibilitychange", save);
})();`;
  return (
    <>
      {buildSplashStartupImages(scheme).map((image) => (
        <link key={image.url} rel="apple-touch-startup-image" href={image.url} media={image.media} />
      ))}
      <script dangerouslySetInnerHTML={{ __html: script }} />
    </>
  );
}
