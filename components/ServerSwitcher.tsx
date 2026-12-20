"use client";
import { useState, useCallback, useEffect, useRef } from "react";
import { useWatchHistory } from "@/context/WatchHistoryContext";
import { useAnimeTheme } from "@/context/AnimeThemeContext";
import DownloadModal from "@/components/DownloadModal";
import { getAbyssServerUrl } from "@/lib/customServers";

interface Server {
  id: number;
  name: string;
  key: string;
  badge?: string;
}

interface Props {
  tmdbId: number | string;
  type: "movie" | "tv";
  title?: string;
  season?: number;
  episode?: number;
  trailerKey?: string | null;
  videos?: { id?: string; key: string; name: string; type: string; site?: string; official?: boolean }[];
  posterPath?: string | null;
  backdropPath?: string | null;
  runtimeMinutes?: number | null;
}

function buildServerUrl(server: Server, props: Props, isAnimeTheme?: boolean, startAt?: number): string {
  const { tmdbId, type, season = 1, episode = 1 } = props;
  const id = String(tmdbId);

  switch (server.key) {
    case "cinesrc":
      return type === "movie"
        ? `https://cinesrc.st/embed/movie/${id}`
        : `https://cinesrc.st/embed/tv/${id}?s=${season}&e=${episode}`;
    case "vidrock":
      return type === "movie"
        ? `https://vidrock.net/movie/${id}`
        : `https://vidrock.net/tv/${id}/${season}/${episode}`;
    case "vidfast":
      return type === "movie"
        ? `https://vidfast.vc/movie/${id}?autoPlay=true&theme=e50914`
        : `https://vidfast.vc/tv/${id}/${season}/${episode}?autoPlay=true&theme=e50914`;
    case "vidsrcsu":
      return type === "movie"
        ? `https://vidsrc.su/embed/movie/${id}`
        : `https://vidsrc.su/embed/tv/${id}/${season}/${episode}`;
    case "autoembed":
      return type === "movie"
        ? `https://autoembed.me/movie/tmdb/${id}`
        : `https://autoembed.me/tv/tmdb/${id}-${season}-${episode}`;
    case "abyss":
      return getAbyssServerUrl(id, type, season, episode);
    default:
      return type === "movie"
        ? `https://cinesrc.st/embed/movie/${id}`
        : `https://cinesrc.st/embed/tv/${id}?s=${season}&e=${episode}`;
  }
}

const SERVERS: Server[] = [
  { id: 1, name: "Server 1", key: "cinesrc" },
  { id: 2, name: "Server 2", key: "vidrock" },
  { id: 3, name: "Server 3", key: "vidfast" },
  { id: 4, name: "Server 4", key: "vidsrcsu" },
  { id: 5, name: "Server 5", key: "autoembed" },
  { id: 6, name: "Server 6", key: "abyss" },
];

export default function ServerSwitcher(props: Props) {
  const {
    trailerKey,
    title,
    tmdbId,
    type,
    season = 1,
    episode = 1,
    posterPath,
    backdropPath,
    runtimeMinutes,
  } = props;
  const { addHistory, updateProgress, getHistoryItem } = useWatchHistory();
  const { isAnimeTheme } = useAnimeTheme();
  const [activeServer, setActiveServer] = useState(0);
  const [isTrailerActive, setIsTrailerActive] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [showHelp, setShowHelp] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [adBlockEnabled, setAdBlockEnabled] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("fardtv_adblock");
        return saved === null ? true : saved === "1";
      } catch {
        return true;
      }
    }
    return true;
  });
  const toggleAdBlock = useCallback(() => {
    setAdBlockEnabled((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem("fardtv_adblock", next ? "1" : "0");
        } catch {}
      }
      return next;
    });
  }, []);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [resumeToast, setResumeToast] = useState<string | null>(null);
  const [startAtSec, setStartAtSec] = useState<number>(0);
  const currentTimeRef = useRef<number>(0);
  const playerContainerRef = useRef<HTMLDivElement>(null);

  // Total duration in seconds
  const totalDurationSec =
    runtimeMinutes && runtimeMinutes > 0
      ? runtimeMinutes * 60
      : type === "movie"
      ? 7200
      : 2700;

  // Check initial resume point (URL query `startAt` or localStorage history)
  useEffect(() => {
    if (!tmdbId) return;
    let initialTime = 0;
    if (typeof window !== "undefined") {
      const q = new URLSearchParams(window.location.search).get("startAt");
      if (q && !isNaN(Number(q)) && Number(q) > 15) {
        initialTime = Number(q);
      }
    }
    if (initialTime === 0) {
      const saved = getHistoryItem(Number(tmdbId), type, season, episode);
      if (saved?.currentTime && saved.currentTime > 15) {
        initialTime = saved.currentTime;
      }
    }

    if (initialTime >= 30) {
      setStartAtSec(initialTime);
      currentTimeRef.current = initialTime;
      const mins = Math.floor(initialTime / 60);
      setResumeToast(`Resuming playback from ${mins}m...`);
      const toastTimer = setTimeout(() => setResumeToast(null), 4000);
      return () => clearTimeout(toastTimer);
    } else if (initialTime > 0) {
      setStartAtSec(initialTime);
      currentTimeRef.current = initialTime;
    }
  }, [tmdbId, type, season, episode, getHistoryItem]);

  // Initial history entry
  useEffect(() => {
    if (tmdbId && title) {
      addHistory({
        id: Number(tmdbId),
        type,
        title,
        season: type === "tv" ? season : undefined,
        episode: type === "tv" ? episode : undefined,
        poster_path: posterPath,
        backdrop_path: backdropPath,
        duration: totalDurationSec,
      });
    }
  }, [tmdbId, type, title, season, episode, posterPath, backdropPath, totalDurationSec, addHistory]);

  // Real-time playback message listener (VidLink PLAYER_EVENT & standard embeds)
  useEffect(() => {
    if (!tmdbId || !title) return;

    let lastProgressSave = 0;

    const handleMessage = (event: MessageEvent) => {
      try {
        const data = event.data;
        if (!data) return;

        // VidLink PLAYER_EVENT
        if (data.type === "PLAYER_EVENT" && data.data) {
          const { currentTime, duration } = data.data;
          if (typeof currentTime === "number" && currentTime > 0) {
            currentTimeRef.current = currentTime;
            const now = Date.now();
            if (now - lastProgressSave >= 8000) {
              lastProgressSave = now;
              const dur = typeof duration === "number" && duration > 0 ? duration : totalDurationSec;
              updateProgress(Number(tmdbId), type, currentTime, dur, {
                title,
                poster_path: posterPath,
                backdrop_path: backdropPath,
                season: type === "tv" ? season : undefined,
                episode: type === "tv" ? episode : undefined,
              });
            }
          }
        }

        // Generic timeupdate event
        if (data.event === "timeupdate" || data.type === "timeupdate") {
          const time = Number(data.currentTime ?? data.time ?? data.data?.currentTime);
          const dur = Number(data.duration ?? data.data?.duration ?? totalDurationSec);
          if (!isNaN(time) && time > 0) {
            currentTimeRef.current = time;
            const now = Date.now();
            if (now - lastProgressSave >= 8000) {
              lastProgressSave = now;
              updateProgress(Number(tmdbId), type, time, dur, {
                title,
                poster_path: posterPath,
                backdrop_path: backdropPath,
                season: type === "tv" ? season : undefined,
                episode: type === "tv" ? episode : undefined,
              });
            }
          }
        }
      } catch {}
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [tmdbId, type, title, season, episode, posterPath, backdropPath, totalDurationSec, updateProgress]);

  // Active watching session timer (ticks every 15s as fallback while tab is active)
  useEffect(() => {
    if (!tmdbId || !title || isTrailerActive || isLoading) return;

    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      currentTimeRef.current += 15;
      if (currentTimeRef.current > totalDurationSec) {
        currentTimeRef.current = totalDurationSec;
      }

      updateProgress(Number(tmdbId), type, currentTimeRef.current, totalDurationSec, {
        title,
        poster_path: posterPath,
        backdrop_path: backdropPath,
        season: type === "tv" ? season : undefined,
        episode: type === "tv" ? episode : undefined,
      });
    }, 15000);

    return () => clearInterval(interval);
  }, [tmdbId, type, title, season, episode, posterPath, backdropPath, isTrailerActive, isLoading, totalDurationSec, updateProgress]);

  const currentServer = SERVERS[activeServer] || SERVERS[0];
  const trailerEmbedUrl = trailerKey
    ? `https://www.youtube.com/embed/${trailerKey}?autoplay=1&rel=0`
    : null;

  const src = isTrailerActive && trailerEmbedUrl
    ? trailerEmbedUrl
    : buildServerUrl(currentServer, props, isAnimeTheme, startAtSec);

  // Auto-dismiss loading after 2.5s so iframe controls are never blocked
  useEffect(() => {
    setIsLoading(true);
    setShowHelp(false);
    const timer = setTimeout(() => {
      setIsLoading(false);
    }, 2500);
    return () => clearTimeout(timer);
  }, [src]);

  // Sync fullscreen state with document
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("webkitfullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", handleFullscreenChange);
    };
  }, []);

  const toggleFullscreen = useCallback(() => {
    const el = playerContainerRef.current;
    if (!el) return;

    if (!document.fullscreenElement) {
      if (el.requestFullscreen) {
        el.requestFullscreen().catch(() => {});
      } else if ((el as any).webkitRequestFullscreen) {
        (el as any).webkitRequestFullscreen();
      }
      try {
        if (typeof screen !== "undefined" && screen.orientation && typeof (screen.orientation as any).lock === "function") {
          (screen.orientation as any).lock("landscape").catch(() => {});
        }
      } catch {}
    } else {
      try {
        if (typeof screen !== "undefined" && screen.orientation && typeof (screen.orientation as any).unlock === "function") {
          (screen.orientation as any).unlock();
        }
      } catch {}
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      } else if ((document as any).webkitExitFullscreen) {
        (document as any).webkitExitFullscreen();
      }
    }
  }, []);

  const switchServer = useCallback((idx: number) => {
    if (idx === activeServer && !isTrailerActive) return;
    setIsTrailerActive(false);
    setActiveServer(idx);
    setIsLoading(true);
    setShowHelp(false);
  }, [activeServer, isTrailerActive]);

  const handleLoad = useCallback(() => {
    setIsLoading(false);
  }, []);

  const handleIframeError = useCallback(() => {
    setIsLoading(false);
    setShowHelp(true);
  }, []);

  return (
    <section aria-label="Video player" className="relative w-full">
      {/* Ambient Cinema Theater Glow behind the player */}
      <div className="absolute -inset-3 rounded-3xl blur-2xl opacity-50 pointer-events-none transition-all duration-500 bg-gradient-to-r from-red-600/15 via-red-500/10 to-red-700/15" />

      {/* Main Player Container */}
      <div className="relative rounded-2xl overflow-hidden border border-white/[0.08] bg-[#0c0e15] shadow-2xl">
        {/* Sleek Servers Header & Pill Bar */}
        <div className="p-3 sm:p-4 bg-[#12141c] border-b border-white/[0.08]">
          {/* Header Row: SERVERS + Active Server Name + Actions */}
          <div className="flex items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold tracking-[0.2em] text-zinc-500 uppercase">
                {isTrailerActive ? "TRAILER" : "SERVER"}
              </span>
              <span className="text-xs sm:text-sm font-semibold text-white tracking-wide truncate max-w-[170px] sm:max-w-none">
                {isTrailerActive ? "Official Trailer (4K)" : currentServer.name}
              </span>
            </div>

            {/* Right Actions: Subtitles, Download, Fullscreen */}
            <div className="flex items-center gap-1.5 shrink-0">
              {isTrailerActive && trailerKey && (
                <a
                  href={`https://www.youtube.com/watch?v=${trailerKey}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-red-400 hover:text-white bg-red-600/10 hover:bg-red-600 border border-red-500/20 transition-all cursor-pointer"
                  title="Open YouTube"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                    <path d="M10 15l5.19-3L10 9v6m11.56-7.83c.13.47.22 1.1.28 1.9.07.8.1 1.49.1 2.09L22 12c0 2.19-.16 3.8-.44 4.83-.25.9-.83 1.48-1.73 1.73-.47.13-1.33.22-2.65.28-1.3.07-2.49.1-3.59.1L12 2c-4.19 0-6.8-.16-7.83-.44-.9-.25-1.48-.83-1.73-1.73-.13-.47-.22-1.1-.28-1.9-.07-.8-.1-1.49-.1-2.09L2 12c0-2.19.16-3.8.44-4.83.25-.9.83-1.48 1.73-1.73.47-.13 1.33-.22 2.65-.28 1.3-.07 2.49-.1 3.59-.1L12 2c4.19 0 6.8.16 7.83.44.9.25 1.48.83 1.73 1.73z"/>
                  </svg>
                  <span className="hidden sm:inline text-[11px]">YouTube</span>
                </a>
              )}

              {/* AdBlock Popup/Redirect Shield Toggle (ON by default) */}
              <button
                type="button"
                onClick={toggleAdBlock}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  adBlockEnabled
                    ? "bg-emerald-600/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-600/30"
                    : "bg-white/[0.05] text-zinc-400 border-white/[0.08] hover:text-white hover:bg-white/[0.1]"
                }`}
                title={adBlockEnabled ? "AdBlock Aktif (blokir pop-up & redirect). Klik jika server menolak diputar." : "AdBlock Nonaktif. Klik untuk aktifkan blokir iklan pop-up."}
                aria-pressed={adBlockEnabled}
                aria-label="Toggle AdBlock"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  {adBlockEnabled && <path d="m9 12 2 2 4-4" />}
                </svg>
                <span className="hidden sm:inline text-[11px] font-medium">
                  {adBlockEnabled ? "AdBlock ON" : "AdBlock OFF"}
                </span>
              </button>

              {title && (
                <a
                  href={`https://www.google.com/search?q=${encodeURIComponent(
                    (type === "tv"
                      ? `${title} S${String(season).padStart(2, "0")}E${String(episode).padStart(2, "0")}`
                      : title
                    )
                      .replace(/[:\/\\#?&]/g, " ")
                      .replace(/\s+/g, " ")
                      .trim() + " subtitle srt download"
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-zinc-300 hover:text-white bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] transition-colors cursor-pointer"
                  title="Search & Download Subtitles (.SRT)"
                  aria-label="Search & Download Subtitles"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <rect width="20" height="15" x="2" y="4.5" rx="2" />
                    <line x1="7" y1="12" x2="17" y2="12" />
                    <line x1="7" y1="15" x2="13" y2="15" />
                  </svg>
                  <span className="text-[11px] font-medium">Subtitles</span>
                </a>
              )}

              <button
                type="button"
                onClick={() => setDownloadOpen(true)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-zinc-300 hover:text-white bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] transition-colors cursor-pointer"
                title="Download & Streams"
                aria-label="Download & Streams"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
                <span className="text-[11px] font-medium">Download</span>
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                className="flex items-center justify-center w-8 h-8 rounded-lg text-zinc-300 hover:text-white bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] transition-colors cursor-pointer shrink-0"
                title={isFullscreen ? "Exit Fullscreen" : "Fullscreen Player"}
                aria-label={isFullscreen ? "Exit Fullscreen" : "Fullscreen Player"}
              >
                {isFullscreen ? (
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
                  </svg>
                ) : (
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
                  </svg>
                )}
              </button>
            </div>
          </div>

          {/* Clean Horizontal Scrollable Server Selector */}
          <div
            className="flex items-center gap-2 overflow-x-auto pb-1.5 pt-0.5 scroll-snap-x scrollbar-none -mx-1 px-1"
            role="group"
            aria-label="Streaming server selection"
          >
            {/* Trailer Pill */}
            {trailerEmbedUrl && (
              <button
                type="button"
                onClick={() => {
                  setIsTrailerActive(true);
                  setIsLoading(true);
                  setShowHelp(false);
                }}
                aria-pressed={isTrailerActive}
                aria-label="Play Trailer"
                className={`shrink-0 scroll-snap-item flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200 cursor-pointer ${
                  isTrailerActive
                    ? "bg-amber-500 text-black shadow-md font-bold"
                    : "bg-white/[0.04] text-amber-300 hover:text-white hover:bg-white/[0.08] border border-amber-500/25"
                }`}
              >
                <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                  <path d="M5 3l14 9-14 9V3z" />
                </svg>
                <span>Trailer</span>
              </button>
            )}

            {/* Servers List */}
            {SERVERS.map((server, idx) => {
              const isActive = !isTrailerActive && idx === activeServer;
              return (
                <button
                  key={server.id}
                  onClick={() => switchServer(idx)}
                  aria-pressed={isActive}
                  aria-label={`Switch to ${server.name}`}
                  className={`shrink-0 scroll-snap-item flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all duration-200 cursor-pointer ${
                    isActive
                      ? "bg-red-600 text-white shadow-md font-semibold border border-red-500/40"
                      : "bg-white/[0.04] text-zinc-300 hover:text-white hover:bg-white/[0.08] border border-white/[0.06]"
                  }`}
                >
                  <span className="whitespace-nowrap">{server.name}</span>

                  {server.badge && (
                    <span
                      className={`text-[9px] font-bold uppercase px-1 py-0.2 rounded ${
                        isActive
                          ? "bg-black/30 text-white"
                          : "bg-white/[0.08] text-zinc-400"
                      }`}
                    >
                      {server.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Video Player Display: Responsive height so subtitle popups have room on mobile */}
        <div
          ref={playerContainerRef}
          className="relative w-full aspect-video min-h-[275px] xs:min-h-[310px] sm:min-h-0 bg-black [&:fullscreen]:aspect-auto [&:fullscreen]:w-screen [&:fullscreen]:h-screen"
          style={{ transform: "translateZ(0)", willChange: "transform" }}
        >
          {/* Resume Playback Notification Pill */}
          {resumeToast && (
            <div className="absolute top-4 left-4 z-30 flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-black/85 border border-white/20 text-xs font-bold text-white shadow-2xl backdrop-blur-md animate-fade-in pointer-events-none">
              <span className="w-2 h-2 rounded-full bg-red-600 animate-pulse" />
              <span>{resumeToast}</span>
            </div>
          )}

          {/* Floating Exit Fullscreen Button when in fullscreen mode */}
          {isFullscreen && (
            <button
              type="button"
              onClick={toggleFullscreen}
              className="absolute top-4 right-4 z-50 flex items-center justify-center w-9 h-9 rounded-full bg-black/80 hover:bg-black text-white border border-white/20 shadow-2xl backdrop-blur-md cursor-pointer transition-all active:scale-95 shrink-0"
              title="Exit Fullscreen"
              aria-label="Exit Fullscreen"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
              </svg>
            </button>
          )}

          {/* Subtle non-blocking Loading Indicator */}
          {isLoading && (
            <div className="absolute top-0 left-0 right-0 z-10 flex items-center justify-between px-4 py-2.5 bg-black/75 backdrop-blur-sm pointer-events-none">
              <div className="flex items-center gap-2.5">
                <div
                  className="w-3.5 h-3.5 border-2 border-transparent border-t-red-600 rounded-full animate-spin"
                  role="status"
                  aria-label="Loading video..."
                />
                <p className="text-xs font-medium text-zinc-300">
                  Connecting to <span className="text-red-400 font-semibold">{isTrailerActive ? "Official Trailer" : currentServer.name}</span>...
                </p>
              </div>
              <span className="text-[11px] text-zinc-500">Fast streaming</span>
            </div>
          )}

          {/* Error / Help overlay */}
          {showHelp && !isTrailerActive && (
            <div className="absolute inset-0 flex items-center justify-center z-20 bg-black/95 backdrop-blur-md">
              <div className="text-center px-6 max-w-md">
                <div className="w-14 h-14 rounded-full bg-red-600/15 border border-red-600/30 flex items-center justify-center mx-auto mb-3 text-red-500">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
                    <line x1="12" y1="9" x2="12" y2="13" />
                    <line x1="12" y1="17" x2="12.01" y2="17" />
                  </svg>
                </div>
                <h3 className="font-bold text-lg text-white mb-2">
                  Server Busy or Unavailable
                </h3>
                <p className="text-xs text-zinc-400 mb-6 leading-relaxed">
                  <span className="text-zinc-200 font-semibold">{currentServer.name}</span> cannot be reached at this moment. Please switch to another server above.
                </p>
                <div className="flex flex-wrap gap-2 justify-center">
                  {SERVERS.filter((_, idx) => idx !== activeServer).slice(0, 4).map((server) => {
                    const targetIdx = SERVERS.findIndex((s) => s.id === server.id);
                    return (
                      <button
                        key={server.id}
                        onClick={() => switchServer(targetIdx)}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold bg-white/[0.08] hover:bg-red-600 text-zinc-200 hover:text-white border border-white/[0.1] transition-all cursor-pointer"
                      >
                        Try {server.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* High compatibility wildcard fullscreen iframe */}
          <iframe
            key={`${src}-${isTrailerActive ? "trailer" : activeServer}-${adBlockEnabled ? "ab1" : "ab0"}`}
            src={src}
            title={isTrailerActive ? "Official Trailer" : `Streaming Player - ${currentServer.name}`}
            className="absolute inset-0 w-full h-full border-0"
            allow="accelerometer *; autoplay *; clipboard-write *; encrypted-media *; gyroscope *; picture-in-picture *; web-share *; fullscreen *"
            allowFullScreen={true}
            loading="eager"
            referrerPolicy="no-referrer-when-downgrade"
            sandbox={
              adBlockEnabled && !isTrailerActive
                ? "allow-scripts allow-same-origin allow-forms allow-presentation"
                : undefined
            }
            onLoad={handleLoad}
            onError={handleIframeError}
          />
        </div>

        {/* Mobile Touch Area / Scroll Gutter (Prevents getting trapped by iframe touches) */}
        <div className="sm:hidden flex items-center justify-between px-3.5 py-2 bg-[#0e1017] border-t border-white/[0.05] text-[11px] text-zinc-400 select-none">
          <span className="flex items-center gap-1.5 text-zinc-400">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-red-500">
              <path d="M12 5v14M5 12l7 7 7-7"/>
            </svg>
            Scroll down for info & synopsis
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setDownloadOpen(true)}
              className="flex items-center gap-1 text-zinc-300 hover:text-white font-semibold cursor-pointer"
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              <span>Download</span>
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="flex items-center gap-1 text-zinc-300 hover:text-white font-semibold cursor-pointer"
            >
              <span>Play Fullscreen</span>
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      <DownloadModal
        isOpen={downloadOpen}
        onClose={() => setDownloadOpen(false)}
        tmdbId={tmdbId}
        type={type}
        title={title ?? "Video"}
        season={season}
        episode={episode}
        posterPath={posterPath}
      />
    </section>
  );
}
