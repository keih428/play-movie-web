"use client";

// video-player.tsx を模倣した、ストーリーズ風(左右中央タップ)の動画プレイヤー。
// デフォルトの UI(見出し・メタ情報・プレースホルダ)はすべて無し。動画の埋め込み領域だけを出す。

import { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import {
  calculateSeekSeconds,
  extractYouTubeVideoId,
  getVideoSourceForSet,
} from "@/lib/domain/video";
import type { ParsedMatch, ParsedPlay, VideoSyncSettings } from "@/lib/domain/types";

declare global {
  interface Window {
    YT?: {
      Player: new (
        elementId: string,
        config: {
          videoId?: string;
          playerVars?: Record<string, number | string>;
          events?: {
            onReady?: () => void;
          };
        },
      ) => {
        destroy: () => void;
        cueVideoById: (videoId: string) => void;
        seekTo: (seconds: number, allowSeekAhead: boolean) => void;
        playVideo: () => void;
        pauseVideo: () => void;
        getCurrentTime: () => number;
        getPlayerState?: () => number;
        setPlaybackRate?: (rate: number) => void;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

type StoryClip = {
  /** このクリップの基準になるプレー(セットと再生位置の計算に使う)。 */
  startPlay: ParsedPlay;
  /** クリップの頭の時刻(秒)。タップで移動するときはこれにシークする。 */
  seekSeconds: number;
  durationSeconds?: number;
};

export type PlayRequest = {
  index: number;
  token: number;
}

type VideoPlayerForClipsProps = {
  match?: ParsedMatch;
  settings: VideoSyncSettings;
  /** 続けて再生するクリップの一覧(順番通り)。 */
  clips: StoryClip[];

  headerAction: ReactNode;
  /** 表示しているクリップが変わったら親に知らせる(省略可)。 */
  onActiveIndexChange?: (index: number) => void;
  /** 親からindexを指定してクリップを流すリクエストを伝える */
  playRequest?: PlayRequest;
};

const PLAYER_ELEMENT_ID = "youtube-player-for-clips-slot";

export function VideoPlayerForClips({
  match,
  settings,
  clips,
  headerAction,
  onActiveIndexChange,
  playRequest,
}: VideoPlayerForClipsProps) {
  const playerRef = useRef<{
    destroy: () => void;
    cueVideoById: (videoId: string) => void;
    seekTo: (seconds: number, allowSeekAhead: boolean) => void;
    playVideo: () => void;
    pauseVideo: () => void;
    getCurrentTime: () => number;
  } | null>(null);
  const pollingRef = useRef<number | null>(null);
  const readyRef = useRef(false);
  const [readyToken, setReadyToken] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [playerSeconds, setPlayerSeconds] = useState<number>();
  // シーク完了前に古い再生位置で「終わりを過ぎた」と誤判定しないためのフラグ。
  const armedRef = useRef(false);

  const activeClip = clips[activeIndex];
  const effectiveSetIndex =
    activeClip?.startPlay.setIndex ?? match?.sets[0]?.setIndex;
  const activeVideoSource = getVideoSourceForSet(settings, effectiveSetIndex);
  const videoId = extractYouTubeVideoId(activeVideoSource.youtubeUrl);
  const seekTarget = activeClip
    ? calculateSeekSeconds(activeClip.startPlay, settings, match)
    : undefined;

  const goTo = useCallback(
    (index: number) => {
      if (index < 0 || index >= clips.length) {
        return;
      }
      setActiveIndex(index);
      onActiveIndexChange?.(index);
    },
    [clips.length, onActiveIndexChange],
  );

  useEffect(() => {
    if(!playRequest){
      return;
    }

    goTo(playRequest.index);

    // goTo 先の seekTo + playVideo 効果が走る。一時停止中でも再生を再開させる。
    if(playerRef.current){
      playerRef.current.playVideo()
      setIsPaused(false);
    }
  }, [goTo, playRequest])

  const togglePause = useCallback(() => {
    const player = playerRef.current;
    if (!player || !readyRef.current) {
      return;
    }
    try {
      if (isPaused) {
        player.playVideo();
        setIsPaused(false);
      } else {
        player.pauseVideo();
        setIsPaused(true);
      }
    } catch {
      // プレイヤーがまだ使える状態でなければ何もしない。
    }
  }, [isPaused]);

  useEffect(() => {
    if (!videoId) {
      return;
    }

    let cancelled = false;

    const createPlayer = () => {
      if (
        cancelled || 
        !window.YT || 
        playerRef.current ||
        !document.getElementById(PLAYER_ELEMENT_ID)
      ) {
        return;
      }

      try {
        readyRef.current = false
        playerRef.current = new window.YT.Player(PLAYER_ELEMENT_ID, {
          videoId,
          playerVars: {
             rel: 0,                  // 関連動画(終了画面)を出さない
             controls: 0,             // 再生バー・再生ボタン・音量などの標準コントロールを消す
             modestbranding: 1,       // YouTube ロゴを控えめにする
             iv_load_policy: 3,       // アノテーション(吹き出し)を消す
             disablekb: 1,            // キーボード操作(矢印キーでシーク等)を無効化
             fs: 0,                   // 全画面ボタンを出さない
             playsinline: 1,          // iOS でインライン再生(標準の全画面プレーヤーに切り替えない)
             showinfo: 0,             // タイトル等の情報を出さない(旧パラメータ)
             cc_load_policy: 0,       // 字幕を出さない
          },
          events: {
            onReady: () => {
              // 何もしない(UI を出さないため)。最初のクリップは下のシーク処理で動く。
              readyRef.current = true
              setReadyToken((n) => n+1);
            },
          },
        });
      } catch {
        playerRef.current = null;
      }
    };
 
   // 500ms ごとに再生位置を取得して state に反映する。
    pollingRef.current = window.setInterval(() => {
      if (!playerRef.current || !readyRef.current) {
        return;
      }
      try {
        setPlayerSeconds(playerRef.current.getCurrentTime());
      } catch {
        setPlayerSeconds(undefined);
      }
    }, 500);

    if (window.YT?.Player) {
      createPlayer();
    } else {
      const existingScript = document.getElementById("youtube-iframe-api");
      if (!existingScript) {
        const script = document.createElement("script");
        script.id = "youtube-iframe-api";
        script.src = "https://www.youtube.com/iframe_api";
        document.body.appendChild(script);
      }

      window.onYouTubeIframeAPIReady = createPlayer;
    }

    return () => {
      cancelled = true;
      if (pollingRef.current !== null) {
        window.clearInterval(pollingRef.current);
        pollingRef.current = null;
      }
      playerRef.current?.destroy();
      playerRef.current = null;
      readyRef.current = false
    };
  }, [videoId]);

  // 表示中のクリップが変わったら、その頭までシークして再生する。
  useEffect(() => {
    if (
      !playerRef.current ||
      !readyRef.current ||
      typeof seekTarget !== "number"
    ) {
      return;
    }

    try {
      playerRef.current.seekTo(seekTarget, true);
      playerRef.current.playVideo();
      setIsPaused(false);
    } catch {
      // シークできない状態なら何もしない。
    }
  }, [readyToken, seekTarget]);
  
  // クリップが変わったら、シークが頭に届くまで次への判定を止める。
  useEffect(() => {
    armedRef.current = false;
  }, [activeIndex, seekTarget]);

  // 再生位置が「アクティブなクリップのスタート + duration」を越えたら次のクリップへ。
  useEffect(() => {
    const clip = clips[activeIndex];
    if (
      !clip ||
      typeof clip.durationSeconds !== "number" ||
      typeof playerSeconds !== "number"
    ) {
      return;
    }

    if (!armedRef.current) {
      if (playerSeconds >= clip.seekSeconds - 0.2) {
        armedRef.current = true;
      }
      return;
    }

    const end = clip.seekSeconds + clip.durationSeconds;
    if (playerSeconds <= end) {
      return;
    }

    if (activeIndex + 1 < clips.length) {
      goTo(activeIndex + 1);
    } else {
      // 最後のクリップは次が無いので、一時停止して止める。
      playerRef.current?.pauseVideo();
      if(readyRef.current){
        playerRef.current?.pauseVideo()
      }
      setIsPaused(true);
    }
  }, [activeIndex, clips, goTo, playerSeconds]);

  function playerReadyTokenGuard(): number {
    // video-player.tsx では onReady 後に再シークするために readyToken を使っていたが、
    // このコンポーネントではクリップ変更が起点なので、API 遅延時は最初の
    // seekTo が失敗しても次のタップで拾える。意図的に常時 0 を返す。
    return 0;
  }

  function handleTap(event: React.MouseEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const width = rect.width;

    if (x < width / 3) {
      // 左タップ:前のクリップ。
      goTo(activeIndex - 1);
    } else if (x >= (width * 2) / 3) {
      // 右タップ:次のクリップ。
      goTo(activeIndex + 1);
    } else {
      // 中央タップ:一時停止 / 再生。
      togglePause();
    }
    console.log("handler clicked!!!")
  }

  return (
    <section className="panel">
      <div className="panel-inner video-stage">
        <div className="video-player-header">
          <h2>動画プレーヤー</h2> {/* YouTube IFrame Player API に接続 */}
          {headerAction}
        </div>

        {videoId ? (
          <div className="story-player-embed">
            <div id={PLAYER_ELEMENT_ID} className="story-player-frame" />
            <div className="story-player-tap-layer" onClick={handleTap} />
          </div>
        ) : (
          <div className="video-placeholder">
            <div>
              <strong>
                {activeVideoSource.youtubeUrl || "このセットの動画URLが設定されていません"}
              </strong>
              <p className="muted">
                プレイ選択時の再生位置 =
                <span className="mono">
                  {" "}
                  (play.time / 10 - sourceSetStart) + offset - preroll{" "}
                </span>
              </p>
            </div>
          </div>
        )}

        <div className="meta-grid video-meta-grid">
          <div className="meta-card video-meta-card">
            <span className="muted">試合</span>
            <strong>{match ? `${match.teams.home.name} vs ${match.teams.away.name}` : "-"}</strong>
          </div>
          <div className="meta-card video-meta-card">
            <span className="muted">セット数</span>
            <strong>{match?.sets.length ?? 0}</strong>
          </div>
        </div>
      </div>
    </section>
  );
}