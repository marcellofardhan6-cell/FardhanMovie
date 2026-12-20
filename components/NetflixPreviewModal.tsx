"use client";

import { useEffect, useState, useCallback, useRef, Suspense } from "react";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { usePreviewModal } from "@/context/PreviewModalContext";
import { useFavorites } from "@/context/FavoritesContext";
import { useWatchHistory } from "@/context/WatchHistoryContext";
import { img, displayTitle, displayYear, isTV, Genre, Movie } from "@/lib/tmdb";
import CustomDropdown from "@/components/CustomDropdown";
import { getAbyssServerUrl } from "@/lib/customServers";

export interface CastMember {
  id: number;
  name: string;
  character: string;
  profile_path: string | null;
}

export interface EpisodeItem {
  id: number;
  episode_number: number;
  name: string;
  overview: string | null;
  still_path: string | null;
  runtime: number | null;
  air_date: string | null;
}

interface DetailApiResponse {
  id: number;
  title: string;
  tagline: string | null;
  poster_path: string | null;
  backdrop_path: string | null;
  vote_average: number;
  runtime: string | null;
  year: string;
  genres: Genre[];
  overview: string | null;
  isAnime: boolean;
  seasons: { id: number; name: string; season_number: number; episode_count: number; poster_path?: string | null }[];
  episodes?: EpisodeItem[];
  recommendations: Movie[];
  cast: CastMember[];
}

const SERVERS = [
  { id: "cinesrc", name: "Server 1" },
  { id: "vidrock", name: "Server 2" },
  { id: "vidfast", name: "Server 3" },
  { id: "vidsrcsu", name: "Server 4" },
  { id: "autoembed", name: "Server 5" },
  { id: "abyss", name: "Server 6" },
] as const;

type ServerId = (typeof SERVERS)[number]["id"];

let hasRestoredInitialUrl = false;
let userDismissedId: string | null = null;

const lockLandscape = async () => {
  if (typeof window === "undefined") return;
  try {
    const orientation = window.screen?.orientation;
    if (orientation && typeof (orientation as any).lock === "function") {
      await (orientation as any).lock("landscape").catch(() => {});
      return;
    }
    const scr = window.screen as any;
    if (typeof scr?.lockOrientation === "function") {
      scr.lockOrientation("landscape");
      return;
    }
    if (typeof scr?.mozLockOrientation === "function") {
      scr.mozLockOrientation("landscape");
      return;
    }
    if (typeof scr?.msLockOrientation === "function") {
      scr.msLockOrientation("landscape");
      return;
    }
  } catch {}
};

const unlockOrientation = () => {
  if (typeof window === "undefined") return;
  try {
    const orientation = window.screen?.orientation;
    if (orientation && typeof (orientation as any).unlock === "function") {
      (orientation as any).unlock();
      return;
    }
    const scr = window.screen as any;
    if (typeof scr?.unlockOrientation === "function") {
      scr.unlockOrientation();
      return;
    }
    if (typeof scr?.mozUnlockOrientation === "function") {
      scr.mozUnlockOrientation();
      return;
    }
    if (typeof scr?.msUnlockOrientation === "function") {
      scr.msUnlockOrientation();
      return;
    }
  } catch {}
};

function UrlPreviewListener() {
  const searchParams = useSearchParams();
  const { openPreview, isOpen } = usePreviewModal();
  const isFetchingRef = useRef(false);

  useEffect(() => {
    if (hasRestoredInitialUrl) return;

    let movieId = searchParams.get("movie");
    let seriesId = searchParams.get("series");
    let seasonParam = searchParams.get("season");
    let episodeParam = searchParams.get("episode");

    if (typeof window !== "undefined") {
      const rawParams = new URLSearchParams(window.location.search);
      if (!movieId && rawParams.get("movie")) movieId = rawParams.get("movie");
      if (!seriesId && rawParams.get("series")) seriesId = rawParams.get("series");
      if (!seasonParam && rawParams.get("season")) seasonParam = rawParams.get("season");
      if (!episodeParam && rawParams.get("episode")) episodeParam = rawParams.get("episode");
    }

    const id = movieId || seriesId;
    if (!id || userDismissedId === id) {
      hasRestoredInitialUrl = true;
      if (typeof document !== "undefined") {
        document.documentElement.classList.remove("preview-loading-ssr");
      }
      return;
    }

    if (!isOpen && !isFetchingRef.current) {
      hasRestoredInitialUrl = true;
      const type: "tv" | "movie" = seriesId ? "tv" : "movie";
      const season = seasonParam ? parseInt(seasonParam, 10) : 1;
      const episode = episodeParam ? parseInt(episodeParam, 10) : 1;
      const isPlay = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("play") === "1";

      // 1. Try to read cached preview state from sessionStorage
      let cachedItem: Movie | null = null;
      let cachedDetail: DetailApiResponse | null = null;
      if (typeof window !== "undefined") {
        try {
          const raw = sessionStorage.getItem("fardtv_preview_state");
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed.item && String(parsed.item.id) === String(id)) {
              cachedItem = parsed.item;
              cachedDetail = parsed.detailData || null;
            }
          }
        } catch {}

        // 2. Fallback to watch history if present
        if (!cachedItem) {
          try {
            const rawHist = localStorage.getItem("fardtv_watch_history");
            if (rawHist) {
              const histList = JSON.parse(rawHist);
              if (Array.isArray(histList)) {
                const found = histList.find((h: any) => String(h.id) === String(id));
                if (found) {
                  cachedItem = {
                    id: found.id,
                    title: found.title,
                    name: found.title,
                    poster_path: found.poster_path || null,
                    backdrop_path: found.backdrop_path || null,
                    media_type: type,
                    vote_average: found.vote_average || 0,
                    vote_count: 0,
                    overview: "",
                    release_date: "",
                    first_air_date: "",
                  };
                }
              }
            }
          } catch {}
        }
      }

      // 3. Fallback placeholder so preview/theater mounts on frame 0 without disappearing
      const initialItem: Movie = cachedItem || {
        id: parseInt(id, 10),
        title: "Memuat...",
        name: "Memuat...",
        poster_path: null,
        backdrop_path: null,
        media_type: type,
        vote_average: 0,
        vote_count: 0,
        overview: "",
        release_date: "",
        first_air_date: "",
      };

      // Open preview synchronously on mount!
      openPreview(initialItem, isPlay, season, episode, cachedDetail);
      if (typeof document !== "undefined") {
        document.documentElement.classList.remove("preview-loading-ssr");
      }

      // 4. Fetch full fresh detail in background to update cast, genres & episodes
      isFetchingRef.current = true;
      fetch(`/api/detail?id=${id}&type=${type}&season=${season}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data) {
            const movieItem: Movie = {
              id: data.id,
              title: data.title || data.name || initialItem.title,
              name: data.name || data.title || initialItem.name,
              poster_path: data.poster_path ?? initialItem.poster_path,
              backdrop_path: data.backdrop_path ?? initialItem.backdrop_path,
              media_type: type,
              vote_average: data.vote_average ?? initialItem.vote_average,
              vote_count: data.vote_count ?? initialItem.vote_count,
              overview: data.overview || initialItem.overview,
              release_date: data.year ?? initialItem.release_date,
              first_air_date: data.year ?? initialItem.first_air_date,
            };
            openPreview(movieItem, isPlay, season, episode, data);
          }
        })
        .catch(() => {})
        .finally(() => {
          isFetchingRef.current = false;
        });
    }
  }, [searchParams, isOpen, openPreview]);

  return null;
}

export default function NetflixPreviewModal() {
  const {
    isOpen,
    activeItem,
    autoPlay,
    initialSeason,
    initialEpisode,
    initialDetailData,
    closePreview,
    openPreview,
  } = usePreviewModal();
  const { isFavorite, toggleFavorite } = useFavorites();
  const { addHistory, updateProgress, getHistoryItem } = useWatchHistory();

  const [detailData, setDetailData] = useState<DetailApiResponse | null>(() => {
    if (initialDetailData) return initialDetailData;
    if (typeof window !== "undefined") {
      try {
        const raw = sessionStorage.getItem("fardtv_preview_state");
        if (raw) {
          const parsed = JSON.parse(raw);
          return parsed.detailData || null;
        }
      } catch {}
    }
    return null;
  });
  const [selectedSeason, setSelectedSeason] = useState(1);
  const [selectedEpisode, setSelectedEpisode] = useState(1);
  const [isTheaterOpen, setIsTheaterOpen] = useState(() => {
    if (typeof window !== "undefined") {
      const rawParams = new URLSearchParams(window.location.search);
      return rawParams.get("play") === "1";
    }
    return false;
  });
  const [activeServer, setActiveServer] = useState<ServerId>("cinesrc");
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
  const [controlsVisible, setControlsVisible] = useState(true);
  const [isMobileServerDrawerOpen, setIsMobileServerDrawerOpen] = useState(false);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [isForceLandscape, setIsForceLandscape] = useState(false);
  const controlsTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const sensorArmedAtRef = useRef<number>(0);
  const lastSensorPosRef = useRef<{ x: number; y: number } | null>(null);
  const theaterContainerRef = useRef<HTMLDivElement | null>(null);
  const theaterIframeRef = useRef<HTMLIFrameElement | null>(null);
  const currentTimeRef = useRef<number>(0);
  const lastProgressSaveRef = useRef<number>(0);
  const modalPushedRef = useRef(false);
  const theaterPushedRef = useRef(false);
  const isProgrammaticBackRef = useRef(false);
  const synthesizedRef = useRef(false);

  // Track native fullscreen state changes reliably
  useEffect(() => {
    const handleFullscreenChange = () => {
      const isFs = Boolean(document.fullscreenElement || (document as any).webkitFullscreenElement);
      setIsNativeFullscreen(isFs);
      if (isFs) {
        lockLandscape();
      } else {
        unlockOrientation();
      }
    };
    handleFullscreenChange();
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("webkitfullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", handleFullscreenChange);
    };
  }, []);

  // Sync orientation changes when user physically turns device
  useEffect(() => {
    const handleResizeOrOrientation = () => {
      if (typeof window !== "undefined") {
        if (window.innerWidth > window.innerHeight) {
          setIsForceLandscape(false);
        }
      }
    };
    window.addEventListener("resize", handleResizeOrOrientation);
    window.addEventListener("orientationchange", handleResizeOrOrientation);
    return () => {
      window.removeEventListener("resize", handleResizeOrOrientation);
      window.removeEventListener("orientationchange", handleResizeOrOrientation);
    };
  }, []);

  const resolvedType = activeItem
    ? activeItem.media_type === "tv" || isTV(activeItem)
      ? "tv"
      : "movie"
    : "movie";

  const fav = activeItem ? isFavorite(activeItem.id) : false;

  const [seasonEpisodesMap, setSeasonEpisodesMap] = useState<Record<number, EpisodeItem[]>>({});
  const [loadingSeasonEpisodes, setLoadingSeasonEpisodes] = useState(false);
  // Synchronize initialDetailData when it arrives from cache or UrlPreviewListener
  useEffect(() => {
    if (initialDetailData && activeItem && initialDetailData.id === activeItem.id) {
      setDetailData(initialDetailData);
      if (initialDetailData.episodes && initialDetailData.episodes.length > 0) {
        setSeasonEpisodesMap((prev) => ({
          ...prev,
          [selectedSeason || initialSeason || 1]: initialDetailData.episodes!,
        }));
      }
    }
  }, [initialDetailData, activeItem, selectedSeason, initialSeason]);

  // Continuously persist current preview state to sessionStorage
  useEffect(() => {
    if (typeof window === "undefined" || !isOpen || !activeItem) return;
    try {
      sessionStorage.setItem(
        "fardtv_preview_state",
        JSON.stringify({
          item: activeItem,
          detailData: detailData,
          season: selectedSeason,
          episode: selectedEpisode,
          play: isTheaterOpen,
          server: activeServer,
        })
      );
    } catch {}
  }, [isOpen, activeItem, detailData, selectedSeason, selectedEpisode, isTheaterOpen, activeServer]);


  // Fetch full details when modal opens
  const fetchDetail = useCallback(async (id: number, type: "movie" | "tv", season: number = 1) => {
    try {
      const res = await fetch(`/api/detail?id=${id}&type=${type}&season=${season}`);
      if (!res.ok) return;
      const data: DetailApiResponse = await res.json();
      setDetailData(data);
      if (data.episodes && data.episodes.length > 0) {
        setSeasonEpisodesMap((prev) => ({ ...prev, [season]: data.episodes! }));
      }
      if (data.seasons && data.seasons.length > 0) {
        const validSeason = data.seasons.find((s) => s.season_number > 0);
        if (validSeason && season === 1 && validSeason.season_number !== 1) {
          setSelectedSeason(validSeason.season_number);
        }
      }
    } catch {}
  }, []);

  const handleSeasonChange = useCallback(
    async (newSeason: number) => {
      setSelectedSeason(newSeason);
      setSelectedEpisode(1);
      if (!seasonEpisodesMap[newSeason] && activeItem) {
        setLoadingSeasonEpisodes(true);
        try {
          const res = await fetch(`/api/episodes?id=${activeItem.id}&season=${newSeason}`);
          if (res.ok) {
            const json = await res.json();
            if (json.episodes && json.episodes.length > 0) {
              setSeasonEpisodesMap((prev) => ({ ...prev, [newSeason]: json.episodes }));
            }
          }
        } catch (err) {
          console.error("Failed to load season episodes:", err);
        } finally {
          setLoadingSeasonEpisodes(false);
        }
      }
    },
    [seasonEpisodesMap, activeItem]
  );

  const enterNativeFullscreen = useCallback(async () => {
    try {
      const el = theaterContainerRef.current || document.documentElement;
      if (!document.fullscreenElement && !(document as any).webkitFullscreenElement) {
        if (el.requestFullscreen) {
          await el.requestFullscreen().catch(() => {});
        } else if ((el as any).webkitRequestFullscreen) {
          (el as any).webkitRequestFullscreen();
        }
      }
      setIsNativeFullscreen(true);
      await lockLandscape();
    } catch {
      setIsNativeFullscreen(true);
      await lockLandscape();
    }
  }, []);

  const exitNativeFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement || (document as any).webkitFullscreenElement) {
        if (document.exitFullscreen) {
          await document.exitFullscreen().catch(() => {});
        } else if ((document as any).webkitExitFullscreen) {
          (document as any).webkitExitFullscreen();
        }
      }
    } catch {}
    setIsNativeFullscreen(false);
    unlockOrientation();
  }, []);

  const toggleFullscreen = useCallback(async () => {
    if (isNativeFullscreen || document.fullscreenElement || (document as any).webkitFullscreenElement) {
      await exitNativeFullscreen();
    } else {
      await enterNativeFullscreen();
    }
  }, [isNativeFullscreen, enterNativeFullscreen, exitNativeFullscreen]);

  const handleToggleRotate = useCallback(async () => {
    if (isForceLandscape) {
      setIsForceLandscape(false);
      unlockOrientation();
    } else {
      await lockLandscape();
      if (typeof window !== "undefined" && window.innerWidth <= window.innerHeight) {
        setIsForceLandscape(true);
      }
    }
  }, [isForceLandscape]);

  // Start playing in embedded player mode and enter fullscreen directly
  const handleStartPlay = useCallback(
    async (seasonNum?: number, episodeNum?: number) => {
      const sNum = seasonNum !== undefined ? seasonNum : selectedSeason;
      const eNum = episodeNum !== undefined ? episodeNum : selectedEpisode;
      if (seasonNum !== undefined) setSelectedSeason(seasonNum);
      if (episodeNum !== undefined) setSelectedEpisode(episodeNum);
      setIsTheaterOpen(true);
      setControlsVisible(true);

      // On mobile in portrait, automatically orient to landscape
      if (typeof window !== "undefined") {
        const isMobile = window.innerWidth <= 768 || (typeof navigator !== "undefined" && navigator.maxTouchPoints > 0);
        const isPortrait = window.innerWidth <= window.innerHeight;
        if (isMobile && isPortrait) {
          if (!window.screen?.orientation || !("lock" in window.screen.orientation)) {
            setIsForceLandscape(true);
          }
        }
      }

      await enterNativeFullscreen();
      await lockLandscape();

      // Record to Watch History immediately so Continue Watching reflects the new watch
      if (activeItem) {
        const itemTitle = detailData?.title || displayTitle(activeItem);
        const estDuration =
          detailData?.runtime && detailData.runtime.includes("j")
            ? 7200
            : resolvedType === "tv"
            ? 2700
            : 7200;

        const existing = getHistoryItem(activeItem.id, resolvedType, sNum, eNum);
        const startingTime = existing?.currentTime && existing.currentTime > 15 ? existing.currentTime : 10;
        currentTimeRef.current = startingTime;

        addHistory({
          id: activeItem.id,
          type: resolvedType,
          title: itemTitle,
          poster_path: activeItem.poster_path,
          backdrop_path: detailData?.backdrop_path || activeItem.backdrop_path || null,
          vote_average: activeItem.vote_average || detailData?.vote_average || 0,
          season: resolvedType === "tv" ? sNum : undefined,
          episode: resolvedType === "tv" ? eNum : undefined,
          currentTime: startingTime,
          duration: estDuration,
          progress: existing?.progress || 5,
        });
      }
    },
    [activeItem, detailData, resolvedType, selectedSeason, selectedEpisode, enterNativeFullscreen, addHistory, getHistoryItem]
  );

  const stopPlaybackLocally = useCallback(() => {
    if (activeItem && currentTimeRef.current > 0) {
      const itemTitle = detailData?.title || displayTitle(activeItem);
      const estDuration =
        detailData?.runtime && detailData.runtime.includes("j")
          ? 7200
          : resolvedType === "tv"
          ? 2700
          : 7200;

      updateProgress(
        activeItem.id,
        resolvedType,
        currentTimeRef.current,
        estDuration,
        {
          title: itemTitle,
          poster_path: activeItem.poster_path,
          backdrop_path: detailData?.backdrop_path || activeItem.backdrop_path || null,
          season: resolvedType === "tv" ? selectedSeason : undefined,
          episode: resolvedType === "tv" ? selectedEpisode : undefined,
        }
      );
    }
    unlockOrientation();
    setIsForceLandscape(false);
    exitNativeFullscreen();
    setIsMobileServerDrawerOpen(false);
    setIsTheaterOpen(false);
  }, [activeItem, detailData, resolvedType, selectedSeason, selectedEpisode, updateProgress, exitNativeFullscreen]);

  const closeModalLocally = useCallback(() => {
    if (activeItem) {
      userDismissedId = String(activeItem.id);
    }
    hasRestoredInitialUrl = true;
    unlockOrientation();
    setIsForceLandscape(false);
    exitNativeFullscreen();
    setIsMobileServerDrawerOpen(false);
    setIsTheaterOpen(false);
    closePreview();
  }, [activeItem, closePreview, exitNativeFullscreen]);

  const handleStopPlay = useCallback(() => {
    if (theaterPushedRef.current) {
      theaterPushedRef.current = false;
      isProgrammaticBackRef.current = true;
      stopPlaybackLocally();
      if (typeof window !== "undefined") {
        window.history.back();
      }
    } else {
      stopPlaybackLocally();
    }
  }, [stopPlaybackLocally]);

  const handleModalClose = useCallback(() => {
    if (theaterPushedRef.current) {
      theaterPushedRef.current = false;
    }
    if (modalPushedRef.current) {
      modalPushedRef.current = false;
      isProgrammaticBackRef.current = true;
      closeModalLocally();
      if (typeof window !== "undefined") {
        window.history.back();
      }
    } else {
      closeModalLocally();
    }
  }, [closeModalLocally]);

  // Active watch progress tracking in theater mode
  useEffect(() => {
    if (!isTheaterOpen || !activeItem) return;

    const itemTitle = detailData?.title || displayTitle(activeItem);
    const estDuration =
      detailData?.runtime && detailData.runtime.includes("j")
        ? 7200
        : resolvedType === "tv"
        ? 2700
        : 7200;

    const handleMessage = (event: MessageEvent) => {
      try {
        const data = event.data;
        if (!data) return;

        // VidLink / cinesrc PLAYER_EVENT
        if (data.type === "PLAYER_EVENT" && data.data) {
          const { currentTime, duration } = data.data;
          if (typeof currentTime === "number" && currentTime > 0) {
            currentTimeRef.current = Math.round(currentTime);
            const now = Date.now();
            if (now - lastProgressSaveRef.current > 15000) {
              lastProgressSaveRef.current = now;
              updateProgress(
                activeItem.id,
                resolvedType,
                currentTimeRef.current,
                typeof duration === "number" && duration > 0 ? duration : estDuration,
                {
                  title: itemTitle,
                  poster_path: activeItem.poster_path,
                  backdrop_path: detailData?.backdrop_path || activeItem.backdrop_path || null,
                  season: resolvedType === "tv" ? selectedSeason : undefined,
                  episode: resolvedType === "tv" ? selectedEpisode : undefined,
                }
              );
            }
          }
        }

        // Generic timeupdate - throttled to prevent CPU lag and frame drops
        if (data.event === "timeupdate" || data.type === "timeupdate") {
          const time = Number(data.currentTime ?? data.time ?? data.data?.currentTime);
          const dur = Number(data.duration ?? data.data?.duration ?? estDuration);
          if (!isNaN(time) && time > 0) {
            currentTimeRef.current = Math.round(time);
            const now = Date.now();
            if (now - lastProgressSaveRef.current > 15000) {
              lastProgressSaveRef.current = now;
              updateProgress(
                activeItem.id,
                resolvedType,
                currentTimeRef.current,
                dur,
                {
                  title: itemTitle,
                  poster_path: activeItem.poster_path,
                  backdrop_path: detailData?.backdrop_path || activeItem.backdrop_path || null,
                  season: resolvedType === "tv" ? selectedSeason : undefined,
                  episode: resolvedType === "tv" ? selectedEpisode : undefined,
                }
              );
            }
          }
        }
      } catch {}
    };

    window.addEventListener("message", handleMessage);

    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      currentTimeRef.current += 15;
      const now = Date.now();
      if (now - lastProgressSaveRef.current > 15000) {
        lastProgressSaveRef.current = now;
        updateProgress(
          activeItem.id,
          resolvedType,
          currentTimeRef.current,
          estDuration,
          {
            title: itemTitle,
            poster_path: activeItem.poster_path,
            backdrop_path: detailData?.backdrop_path || activeItem.backdrop_path || null,
            season: resolvedType === "tv" ? selectedSeason : undefined,
            episode: resolvedType === "tv" ? selectedEpisode : undefined,
          }
        );
      }
    }, 15000);

    return () => {
      window.removeEventListener("message", handleMessage);
      clearInterval(interval);
    };
  }, [isTheaterOpen, activeItem, resolvedType, selectedSeason, selectedEpisode, detailData, updateProgress]);

  // Handle mobile / browser back button (undo) or swipe gesture safely
  useEffect(() => {
    const onPopState = () => {
      if (isProgrammaticBackRef.current) {
        isProgrammaticBackRef.current = false;
        return;
      }

      // If theater was open, clicking browser Back exits fullscreen video and returns to the modal details
      if (isTheaterOpen) {
        theaterPushedRef.current = false;
        stopPlaybackLocally();
        return;
      }

      // If modal was open, clicking browser Back closes modal and returns to the home page
      if (isOpen) {
        modalPushedRef.current = false;
        closeModalLocally();
        return;
      }
    };

    window.addEventListener("popstate", onPopState);

    return () => {
      window.removeEventListener("popstate", onPopState);
    };
  }, [isTheaterOpen, isOpen, stopPlaybackLocally, closeModalLocally]);

  // Show / hide floating controls on mouse movement or touch in fullscreen mode
  const handleUserActivity = useCallback(() => {
    setControlsVisible((prev) => {
      if (!prev) return true;
      return prev;
    });
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    controlsTimeoutRef.current = setTimeout(() => {
      setIsMobileServerDrawerOpen((drawerOpen) => {
        if (!drawerOpen) {
          sensorArmedAtRef.current = Date.now() + 180;
          lastSensorPosRef.current = null;
          setControlsVisible(false);
        }
        return drawerOpen;
      });
    }, 4500);
  }, []);

  // Switch server reliably
  const handleSwitchServer = useCallback(
    (serverKey: ServerId) => {
      setActiveServer(serverKey);
      setIsMobileServerDrawerOpen(false);
      handleUserActivity();
      if (typeof window !== "undefined") {
        try {
          sessionStorage.setItem("fardtv_active_server", serverKey);
          const url = new URL(window.location.href);
          url.searchParams.set("server", serverKey);
          window.history.replaceState(null, "", url.toString());
        } catch {}
      }
    },
    [handleUserActivity]
  );

  // Listen for window-level mouse movement, touches & iframe focus changes when theater is open
  useEffect(() => {
    if (!isTheaterOpen) return;

    // When the user clicks or taps inside the video player, reveal controls once
    // Never force blur() or focus() which interrupts video decoding buffers!
    const onWindowBlur = () => {
      handleUserActivity();
    };

    window.addEventListener("blur", onWindowBlur);
    window.addEventListener("mousemove", handleUserActivity, { passive: true });
    window.addEventListener("touchstart", handleUserActivity, { passive: true });
    window.addEventListener("click", handleUserActivity, { passive: true });

    return () => {
      window.removeEventListener("blur", onWindowBlur);
      window.removeEventListener("mousemove", handleUserActivity);
      window.removeEventListener("touchstart", handleUserActivity);
      window.removeEventListener("click", handleUserActivity);
    };
  }, [isTheaterOpen, handleUserActivity]);

  // Lock both html and body scrolling and hide scrollbars completely in theater mode
  useEffect(() => {
    if (isTheaterOpen) {
      document.documentElement.classList.add("theater-active");
      document.body.classList.add("theater-active");
      document.documentElement.style.overflow = "hidden";
      document.body.style.overflow = "hidden";
    } else {
      document.documentElement.classList.remove("theater-active");
      document.body.classList.remove("theater-active");
      if (isOpen) {
        document.documentElement.style.overflow = "hidden";
        document.body.style.overflow = "hidden";
      } else {
        document.documentElement.style.overflow = "";
        document.body.style.overflow = "";
      }
    }

    return () => {
      document.documentElement.classList.remove("theater-active");
      document.body.classList.remove("theater-active");
    };
  }, [isTheaterOpen, isOpen]);

  const handleStartPlayRef = useRef(handleStartPlay);
  useEffect(() => {
    handleStartPlayRef.current = handleStartPlay;
  }, [handleStartPlay]);

  const lastProcessedIdRef = useRef<number | null>(null);
  const wasOpenRef = useRef<boolean>(false);

  // Synchronize active preview and playback state with URL search params and history stack
  useEffect(() => {
    if (typeof window === "undefined") return;

    if (isOpen && activeItem) {
      wasOpenRef.current = true;
      userDismissedId = null;
      const isTv = activeItem.media_type === "tv" || resolvedType === "tv";
      const currentUrl = new URL(window.location.href);

      const modalParams = new URLSearchParams();
      if (isTv) {
        modalParams.set("series", String(activeItem.id));
        modalParams.set("season", String(selectedSeason));
        modalParams.set("episode", String(selectedEpisode));
      } else {
        modalParams.set("movie", String(activeItem.id));
      }
      const modalSearch = "?" + modalParams.toString();
      const modalUrl = currentUrl.pathname + modalSearch + currentUrl.hash;

      const playParams = new URLSearchParams(modalParams);
      playParams.set("play", "1");
      playParams.set("server", activeServer);
      const playSearch = "?" + playParams.toString();
      const playUrl = currentUrl.pathname + playSearch + currentUrl.hash;

      // Handle initial direct page load with query params (e.g. user arrived with ?series=... or ?play=1)
      if (!synthesizedRef.current) {
        synthesizedRef.current = true;
        const initialHadParams =
          currentUrl.searchParams.has("movie") ||
          currentUrl.searchParams.has("series");

        if (initialHadParams) {
          // Synthesize base history entry so browser Back button won't navigate away from FardTV
          try {
            window.history.replaceState({ fardTvHome: true }, "", currentUrl.pathname);
            window.history.pushState({ fardTvModal: true, itemId: activeItem.id }, "", modalUrl);
            modalPushedRef.current = true;
            if (isTheaterOpen) {
              window.history.pushState({ fardTvTheater: true, fardTvModal: true, itemId: activeItem.id }, "", playUrl);
              theaterPushedRef.current = true;
            }
          } catch {}
          return;
        }
      }

      // Normal navigation on site: push state on entry, replaceState on internal parameter changes
      if (!modalPushedRef.current) {
        modalPushedRef.current = true;
        window.history.pushState({ fardTvModal: true, itemId: activeItem.id }, "", isTheaterOpen ? playUrl : modalUrl);
        if (isTheaterOpen) {
          theaterPushedRef.current = true;
        }
      } else if (isTheaterOpen && !theaterPushedRef.current) {
        theaterPushedRef.current = true;
        window.history.pushState({ fardTvTheater: true, fardTvModal: true, itemId: activeItem.id }, "", playUrl);
      } else {
        const targetUrl = isTheaterOpen ? playUrl : modalUrl;
        const targetState = isTheaterOpen
          ? { fardTvTheater: true, fardTvModal: true, itemId: activeItem.id }
          : { fardTvModal: true, itemId: activeItem.id };
        window.history.replaceState(targetState, "", targetUrl);
      }

      try {
        sessionStorage.setItem(
          "fardtv_active_session",
          JSON.stringify({
            movieId: !isTv ? activeItem.id : null,
            seriesId: isTv ? activeItem.id : null,
            play: isTheaterOpen,
            season: selectedSeason,
            episode: selectedEpisode,
            server: activeServer,
          })
        );
      } catch {}
    } else if (!isOpen && wasOpenRef.current) {
      wasOpenRef.current = false;
      modalPushedRef.current = false;
      theaterPushedRef.current = false;

      const currentUrl = new URL(window.location.href);
      const hadParams =
        currentUrl.searchParams.has("movie") ||
        currentUrl.searchParams.has("series") ||
        currentUrl.searchParams.has("play") ||
        currentUrl.searchParams.has("season") ||
        currentUrl.searchParams.has("episode") ||
        currentUrl.searchParams.has("server");

      if (hadParams) {
        window.history.replaceState({}, "", currentUrl.pathname + currentUrl.hash);
      }

      try {
        sessionStorage.removeItem("fardtv_active_session");
        sessionStorage.removeItem("fardtv_active_server");
      } catch {}
    }
  }, [isOpen, activeItem, resolvedType, isTheaterOpen, selectedSeason, selectedEpisode, activeServer]);

  useEffect(() => {
    if (isOpen && activeItem) {
      if (lastProcessedIdRef.current !== activeItem.id) {
        lastProcessedIdRef.current = activeItem.id;
        if (!initialDetailData || initialDetailData.id !== activeItem.id) {
          setDetailData(null);
          setSeasonEpisodesMap({});
        } else {
          setDetailData(initialDetailData);
          if (initialDetailData.episodes && initialDetailData.episodes.length > 0) {
            setSeasonEpisodesMap((prev) => ({
              ...prev,
              [initialSeason || 1]: initialDetailData.episodes!,
            }));
          }
        }
        setSelectedSeason(initialSeason || 1);
        setSelectedEpisode(initialEpisode || 1);
        setIsTheaterOpen(Boolean(autoPlay));

        // Restore server from URL or sessionStorage if previously selected
        const validServers = ["cinesrc", "vidrock", "vidfast", "vidsrcsu", "autoembed", "abyss"] as const;
        let chosenServer: typeof validServers[number] = "cinesrc";
        if (typeof window !== "undefined") {
          const urlServer = new URLSearchParams(window.location.search).get("server");
          const sessionServer = sessionStorage.getItem("fardtv_active_server");
          if (urlServer && (validServers as readonly string[]).includes(urlServer)) {
            chosenServer = urlServer as typeof validServers[number];
          } else if (sessionServer && (validServers as readonly string[]).includes(sessionServer)) {
            chosenServer = sessionServer as typeof validServers[number];
          }
        }
        setActiveServer(chosenServer);

        fetchDetail(activeItem.id, resolvedType, initialSeason || 1);

        if (autoPlay) {
          handleStartPlayRef.current(initialSeason || 1, initialEpisode || 1);
        }
      }
      document.documentElement.style.overflow = "hidden";
      document.body.style.overflow = "hidden";
    } else if (!isOpen) {
      lastProcessedIdRef.current = null;
      setDetailData(null);
      setSeasonEpisodesMap({});
      setIsTheaterOpen(false);
      document.documentElement.style.overflow = "";
      document.body.style.overflow = "";
    }

    return () => {
      unlockOrientation();
      setIsForceLandscape(false);
      document.documentElement.style.overflow = "";
      document.body.style.overflow = "";
      if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    };
  }, [isOpen, activeItem?.id, resolvedType, autoPlay, initialSeason, initialEpisode, fetchDetail, initialDetailData]);

  // Keyboard navigation
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && isOpen) {
        if (isMobileServerDrawerOpen) {
          setIsMobileServerDrawerOpen(false);
        } else if (isNativeFullscreen) {
          exitNativeFullscreen();
        } else if (isTheaterOpen) {
          handleStopPlay();
        } else {
          handleModalClose();
        }
      }
      if (e.key === "Backspace" && (isTheaterOpen || isOpen)) {
        const target = e.target as HTMLElement | null;
        const isInput = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
        if (!isInput) {
          e.preventDefault();
        }
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isNativeFullscreen, isTheaterOpen, isMobileServerDrawerOpen, exitNativeFullscreen, handleStopPlay, handleModalClose]);

  if (!isOpen || !activeItem) {
    return (
      <Suspense fallback={null}>
        <UrlPreviewListener />
      </Suspense>
    );
  }

  const title = detailData?.title || displayTitle(activeItem);
  const year = detailData?.year || displayYear(activeItem);
  const rating = detailData?.vote_average ?? activeItem.vote_average;
  const overview = detailData?.overview || activeItem.overview;
  const genres = detailData?.genres || [];
  const backdropUrl = detailData?.backdrop_path || activeItem.backdrop_path;
  const validSeasons = (detailData?.seasons || []).filter((s) => s.season_number > 0);
  const currentSeasonObj = validSeasons.find((s) => s.season_number === selectedSeason) || validSeasons[0];
  const episodeCount = currentSeasonObj?.episode_count || seasonEpisodesMap[selectedSeason]?.length || 10;
  const seasonEpisodes = seasonEpisodesMap[selectedSeason] || [];

  // Compute next episode target for TV series / anime fullscreen Next Episode button
  const nextEpisodeTarget = (() => {
    if (resolvedType !== "tv") return null;
    if (selectedEpisode < episodeCount) {
      return { season: selectedSeason, episode: selectedEpisode + 1 };
    }
    const nextSeasonObj = validSeasons.find((s) => s.season_number > selectedSeason);
    if (nextSeasonObj) {
      return { season: nextSeasonObj.season_number, episode: 1 };
    }
    return null;
  })();

  const handleNextEpisode = () => {
    if (!nextEpisodeTarget) return;
    if (nextEpisodeTarget.season !== selectedSeason) {
      handleSeasonChange(nextEpisodeTarget.season);
    }
    handleStartPlay(nextEpisodeTarget.season, nextEpisodeTarget.episode);
    handleUserActivity();
  };

  // Build stream URL for active high-speed Asia-edge servers
  const idStr = String(activeItem.id);
  const streamUrl =
    activeServer === "cinesrc"
      ? resolvedType === "tv"
        ? `https://cinesrc.st/embed/tv/${idStr}?s=${selectedSeason}&e=${selectedEpisode}`
        : `https://cinesrc.st/embed/movie/${idStr}`
      : activeServer === "vidrock"
      ? resolvedType === "tv"
        ? `https://vidrock.net/tv/${idStr}/${selectedSeason}/${selectedEpisode}`
        : `https://vidrock.net/movie/${idStr}`
      : activeServer === "vidfast"
      ? resolvedType === "tv"
        ? `https://vidfast.vc/tv/${idStr}/${selectedSeason}/${selectedEpisode}?autoPlay=true&theme=e50914`
        : `https://vidfast.vc/movie/${idStr}?autoPlay=true&theme=e50914`
      : activeServer === "vidsrcsu"
      ? resolvedType === "tv"
        ? `https://vidsrc.su/embed/tv/${idStr}/${selectedSeason}/${selectedEpisode}`
        : `https://vidsrc.su/embed/movie/${idStr}`
      : activeServer === "autoembed"
      ? resolvedType === "tv"
        ? `https://autoembed.me/tv/tmdb/${idStr}-${selectedSeason}-${selectedEpisode}`
        : `https://autoembed.me/movie/tmdb/${idStr}`
      : getAbyssServerUrl(idStr, resolvedType, selectedSeason, selectedEpisode);

  const currentServerObj = SERVERS.find((s) => s.id === activeServer) || SERVERS[0];

  return (
    <>
      <Suspense fallback={null}>
        <UrlPreviewListener />
      </Suspense>
      {/* 1. NATIVE FULLSCREEN PLAYER OVERLAY */}
      {isTheaterOpen && (
        <div
          ref={theaterContainerRef}
          className={`fixed inset-0 z-[9999] bg-black overflow-hidden flex flex-col select-none ${
            isForceLandscape ? "" : "w-screen h-screen"
          }`}
          style={
            isForceLandscape
              ? {
                  position: "fixed",
                  top: 0,
                  left: 0,
                  width: "100vh",
                  height: "100vw",
                  transform: "rotate(90deg) translateY(-100%)",
                  transformOrigin: "top left",
                  zIndex: 9999,
                }
              : undefined
          }
          onMouseMove={handleUserActivity}
          onClick={handleUserActivity}
          onTouchStart={handleUserActivity}
        >
          {/* Full-screen wake-up sensor (active ONLY while controls are hidden):
              - Desktop: moving cursor >= 3px anywhere on the screen instantly reveals the top bar and unmounts this layer
              - Mobile: tapping anywhere on the screen instantly reveals the top bar and unmounts this layer */}
          {!controlsVisible && (
            <div
              className="absolute inset-0 z-30 bg-transparent"
              onPointerMove={(e) => {
                if (e.pointerType === "touch") return;
                const now = Date.now();
                const pos = { x: e.clientX, y: e.clientY };
                if (now < sensorArmedAtRef.current || !lastSensorPosRef.current) {
                  lastSensorPosRef.current = pos;
                  return;
                }
                const dx = Math.abs(pos.x - lastSensorPosRef.current.x);
                const dy = Math.abs(pos.y - lastSensorPosRef.current.y);
                if (dx >= 3 || dy >= 3) {
                  handleUserActivity();
                }
              }}
              onPointerDown={() => {
                handleUserActivity();
              }}
              onTouchStart={() => {
                handleUserActivity();
              }}
            />
          )}

          {/* Minimal floating server chip when top bar is hidden - solid background (no backdrop-blur/pulse) to avoid GPU video stutter */}
          {!controlsVisible && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleUserActivity();
                if (typeof window !== "undefined" && window.innerWidth < 640) {
                  setIsMobileServerDrawerOpen(true);
                }
              }}
              className="absolute top-3 right-3 sm:top-4 sm:right-6 z-50 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#12141a]/90 hover:bg-black text-white/90 hover:text-white border border-white/20 shadow-lg text-xs font-semibold transition-opacity opacity-55 hover:opacity-100 cursor-pointer active:scale-95"
              title="Pilih Server"
              aria-label="Pilih Server"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
              <span>{currentServerObj.name}</span>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M6 9l6 6 6-6" />
              </svg>
            </button>
          )}

          {/* Floating Fullscreen Top Controls */}
          <div
            className={`absolute top-0 inset-x-0 z-50 flex items-center justify-between p-2.5 sm:p-3 sm:px-6 bg-gradient-to-b from-black/95 via-black/70 to-transparent transition-all duration-300 ${
              controlsVisible
                ? "opacity-100 translate-y-0 pointer-events-auto"
                : "opacity-0 -translate-y-2 pointer-events-none"
            }`}
            onMouseEnter={handleUserActivity}
            onMouseMove={handleUserActivity}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Left: Back & Title info */}
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={handleStopPlay}
                className="flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[#12141a]/95 hover:bg-black text-white border border-white/25 shadow-xl cursor-pointer active:scale-95 transition-colors shrink-0"
                title="Kembali ke Detail"
                aria-label="Kembali ke Detail"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M19 12H5M12 19l-7-7 7-7" />
                </svg>
              </button>
              <div className="flex flex-col min-w-0">
                <span className="text-white text-xs sm:text-sm font-semibold truncate max-w-[130px] sm:max-w-xs md:max-w-md">
                  {title}
                </span>
                {resolvedType === "tv" && (
                  <span className="text-[10px] text-zinc-400 font-medium">
                    Season {selectedSeason} • Episode {selectedEpisode}
                  </span>
                )}
              </div>
            </div>

            {/* Right: Next Episode, Server Controls (Adaptive Desktop vs Mobile) & Actions */}
            <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
              {/* Next Episode Button (TV Series / Anime) */}
              {nextEpisodeTarget && (
                <button
                  type="button"
                  onClick={handleNextEpisode}
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-white/10 hover:bg-red-600 text-white border border-white/20 hover:border-red-500 text-xs font-semibold transition-colors cursor-pointer active:scale-95"
                  title={`Episode Berikutnya (S${nextEpisodeTarget.season} E${nextEpisodeTarget.episode})`}
                  aria-label={`Next Episode S${nextEpisodeTarget.season} E${nextEpisodeTarget.episode}`}
                >
                  <span>Next Ep</span>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M5 4l10 8-10 8V4zm12 0h2v16h-2V4z" />
                  </svg>
                </button>
              )}

              {/* DESKTOP (>= sm): Clean segmented buttons */}
              <div className="hidden sm:flex items-center gap-1 bg-[#12141a]/95 p-1 rounded-xl border border-white/20">
                {SERVERS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handleSwitchServer(s.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      activeServer === s.id
                        ? "bg-red-600 text-white font-bold shadow-md shadow-red-900/30"
                        : "text-zinc-300 hover:text-white hover:bg-white/10"
                    }`}
                  >
                    {s.name}
                  </button>
                ))}
              </div>

              {/* MOBILE (< sm): Single clean button */}
              <button
                type="button"
                onClick={() => setIsMobileServerDrawerOpen(true)}
                className="flex sm:hidden items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#12141a]/95 hover:bg-black text-white border border-white/25 shadow-xl cursor-pointer active:scale-95 transition-colors text-xs font-semibold"
                title="Pilih Server"
                aria-label="Pilih Server"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                <span>{currentServerObj.name}</span>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </button>

              {/* AdBlock Popup/Redirect Shield Toggle (ON by default) */}
              <button
                type="button"
                onClick={toggleAdBlock}
                className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer active:scale-95 ${
                  adBlockEnabled
                    ? "bg-emerald-600/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-600/30"
                    : "bg-[#12141a]/95 text-zinc-400 border-white/20 hover:text-white"
                }`}
                title={adBlockEnabled ? "AdBlock Aktif (blokir pop-up & redirect). Klik jika server menolak diputar." : "AdBlock Nonaktif. Klik untuk aktifkan blokir iklan pop-up."}
                aria-pressed={adBlockEnabled}
                aria-label="Toggle AdBlock"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  {adBlockEnabled && <path d="m9 12 2 2 4-4" />}
                </svg>
                <span className="hidden md:inline">{adBlockEnabled ? "AdBlock ON" : "AdBlock OFF"}</span>
              </button>

              {/* Rotate Button (for mobile landscape) */}
              <button
                type="button"
                onClick={handleToggleRotate}
                className={`p-1.5 sm:p-2 rounded-xl border shadow-xl cursor-pointer active:scale-95 transition-colors ${
                  isForceLandscape
                    ? "bg-red-600 text-white border-red-500 shadow-red-900/40"
                    : "bg-[#12141a]/95 hover:bg-black text-white border-white/20"
                }`}
                title="Rotasi Layar (Landscape)"
                aria-label="Rotasi Layar"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67" />
                </svg>
              </button>

              {/* Fullscreen Button */}
              <button
                type="button"
                onClick={toggleFullscreen}
                className="p-1.5 sm:p-2 rounded-xl bg-[#12141a]/95 hover:bg-black text-white border border-white/20 shadow-xl cursor-pointer active:scale-95 transition-colors"
                title={isNativeFullscreen ? "Exit Fullscreen" : "Fullscreen"}
                aria-label={isNativeFullscreen ? "Exit Fullscreen" : "Fullscreen"}
              >
                {isNativeFullscreen ? (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
                  </svg>
                ) : (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
                  </svg>
                )}
              </button>
            </div>
          </div>

          {/* Video Iframe Container - dedicated GPU compositor layer */}
          <div className="relative w-full h-full bg-black isolate" style={{ transform: "translateZ(0)" }}>
            <iframe
              ref={theaterIframeRef}
              key={`${activeServer}-${idStr}-${selectedSeason}-${selectedEpisode}-${adBlockEnabled ? "ab1" : "ab0"}`}
              src={streamUrl}
              title={title}
              className="w-full h-full border-0 block"
              scrolling="no"
              referrerPolicy="no-referrer-when-downgrade"
              loading="eager"
              sandbox={
                adBlockEnabled
                  ? "allow-scripts allow-same-origin allow-forms allow-presentation"
                  : undefined
              }
              // @ts-ignore
              fetchpriority="high"
              allow="accelerometer *; autoplay *; clipboard-write *; encrypted-media *; gyroscope *; picture-in-picture *; web-share *; fullscreen *"
              allowFullScreen
            />
          </div>

          {/* Mobile Server Drawer / Bottom Sheet */}
          {isMobileServerDrawerOpen && (
            <div
              className="fixed inset-0 z-[10000] flex items-end justify-center bg-black/80 backdrop-blur-sm animate-netflix-backdrop"
              onClick={() => setIsMobileServerDrawerOpen(false)}
            >
              <div
                className="w-full max-w-lg bg-[#181818] border-t border-white/15 rounded-t-2xl p-4 sm:p-5 pb-8 shadow-2xl animate-in slide-in-from-bottom-5 duration-200 select-none"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Handle bar */}
                <div className="w-12 h-1 bg-zinc-600 rounded-full mx-auto mb-3" />

                {/* Header */}
                <div className="flex items-center justify-between pb-3 border-b border-white/10">
                  <h3 className="text-white font-bold text-base">Pilih Server</h3>
                  <button
                    type="button"
                    onClick={() => setIsMobileServerDrawerOpen(false)}
                    className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer transition-all active:scale-95"
                    aria-label="Tutup"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  </button>
                </div>

                {/* Server List */}
                <div className="flex flex-col gap-2 mt-3 max-h-[60vh] overflow-y-auto">
                  {SERVERS.map((s) => {
                    const isSelected = activeServer === s.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => handleSwitchServer(s.id)}
                        className={`w-full p-3.5 rounded-xl border flex items-center justify-between text-left transition-all cursor-pointer active:scale-[0.99] ${
                          isSelected
                            ? "bg-red-600/20 border-red-500 shadow-lg shadow-red-900/20"
                            : "bg-[#202020] hover:bg-[#282828] border-white/10"
                        }`}
                      >
                        <span className={`text-sm font-bold ${isSelected ? "text-white" : "text-zinc-200"}`}>
                          {s.name}
                        </span>
                        <div className="shrink-0 ml-2">
                          {isSelected ? (
                            <div className="w-6 h-6 rounded-full bg-red-600 text-white flex items-center justify-center">
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                                <polyline points="20 6 9 17 4 12" />
                              </svg>
                            </div>
                          ) : (
                            <div className="w-6 h-6 rounded-full border border-white/20" />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Close button at bottom */}
                <button
                  type="button"
                  onClick={() => setIsMobileServerDrawerOpen(false)}
                  className="w-full mt-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-medium text-xs transition-all cursor-pointer active:scale-95"
                >
                  Tutup
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. AUTHENTIC PREVIEW MODAL */}
      <div
        className={`fixed inset-0 z-[120] items-center justify-center p-0 sm:p-4 md:p-6 bg-black/80 backdrop-blur-sm overflow-y-auto animate-netflix-backdrop ${
          isTheaterOpen ? "hidden" : "flex"
        }`}
        role="dialog"
        aria-modal="true"
        aria-label={`Preview: ${title}`}
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            handleModalClose();
          }
        }}
      >
        <div
          className="relative w-full max-w-4xl max-h-[100vh] sm:max-h-[92vh] overflow-y-auto rounded-none sm:rounded-xl my-auto bg-[#181818] text-white shadow-[0_25px_80px_rgba(0,0,0,0.95)] select-none scrollbar-thin scrollbar-thumb-zinc-700 animate-netflix-modal"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Close Modal Button */}
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              handleModalClose();
            }}
            className="absolute top-3 right-3 sm:top-4 sm:right-4 z-50 w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center bg-[#181818]/90 hover:bg-[#2a2a2a] text-white border border-white/20 transition-all cursor-pointer shadow-2xl active:scale-95"
            aria-label="Close modal"
            title="Close (Esc)"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>

          {/* Media Header (Clean Backdrop Banner with Title & Action Buttons) */}
          <div className="relative w-full aspect-video sm:h-[340px] md:h-[420px] bg-black overflow-hidden">
            {backdropUrl ? (
              <Image
                src={`https://image.tmdb.org/t/p/original${backdropUrl}`}
                alt={title}
                fill
                priority
                className="object-cover object-top sm:object-center"
                sizes="(max-width: 1024px) 100vw, 900px"
              />
            ) : (
              <div className="w-full h-full bg-[#12141a] flex items-center justify-center text-zinc-500 text-sm">
                No preview available
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#181818] via-[#181818]/40 via-50% to-transparent pointer-events-none" />
            <div className="absolute inset-0 bg-gradient-to-r from-[#181818]/80 via-transparent to-transparent pointer-events-none" />

            <div className="absolute bottom-4 left-4 right-4 sm:bottom-5 sm:left-8 sm:right-8 z-20">
              <h1 className="text-xl sm:text-2xl md:text-3xl font-black text-white tracking-tight leading-snug mb-2.5 drop-shadow-2xl max-w-2xl">
                {title}
              </h1>

              <div className="flex items-center gap-2.5 sm:gap-3">
                <button
                  type="button"
                  onClick={() => handleStartPlay()}
                  className="inline-flex items-center justify-center gap-2 px-5 sm:px-6 py-2 sm:py-2.5 rounded bg-white hover:bg-white/80 text-black font-extrabold text-xs sm:text-sm transition-all cursor-pointer shadow-xl active:scale-95"
                  title="Play"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M5 3l14 9-14 9V3z" />
                  </svg>
                  <span>Play</span>
                </button>

                <button
                  type="button"
                  onClick={() => toggleFavorite(activeItem)}
                  className={`inline-flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-full border transition-all cursor-pointer shadow-lg active:scale-95 ${
                    fav
                      ? "bg-red-600/20 text-red-500 border-red-500/80 shadow-red-500/30"
                      : "bg-black/60 hover:bg-black/80 text-white hover:text-red-400 border-white/40 hover:border-white"
                  }`}
                  title={fav ? "Remove from Favorites" : "Add to Favorites"}
                  aria-label={fav ? "Remove from Favorites" : "Add to Favorites"}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill={fav ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                  </svg>
                </button>
              </div>
            </div>
          </div>

          {/* Netflix Two-Column Detail Body */}
          <div className="p-4 sm:p-7 space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 sm:gap-7">
              {/* Left Column (Metadata & Synopsis) */}
              <div className="md:col-span-2 space-y-3.5">
                {/* Real TMDB Metadata Row */}
                <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-semibold">
                  {rating && rating > 0 ? (
                    <span className="flex items-center gap-1 font-bold text-amber-400">
                      <span>★</span>
                      <span>{rating.toFixed(1)}</span>
                    </span>
                  ) : null}
                  {year && <span className="text-zinc-300">{year}</span>}
                  <span className="border border-white/30 px-1.5 py-0.5 rounded text-[10px] text-zinc-300 uppercase">
                    {resolvedType === "tv" ? "Series" : "Movie"}
                  </span>
                  {detailData?.runtime && (
                    <span className="text-zinc-300">{detailData.runtime}</span>
                  )}
                </div>

                {/* Synopsis Paragraph */}
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed font-normal">
                  {overview || "No synopsis available for this title."}
                </p>
              </div>

              {/* Right Column (Cast & Genres) */}
              <div className="space-y-2.5 text-xs text-zinc-400">
                {!detailData ? (
                  <div className="space-y-2 animate-pulse">
                    <div className="h-3.5 w-3/4 bg-white/10 rounded" />
                    <div className="h-3.5 w-1/2 bg-white/10 rounded" />
                  </div>
                ) : null}
                {detailData?.cast && detailData.cast.length > 0 && (
                  <div>
                    <span className="text-zinc-500 font-normal">Cast: </span>
                    <span className="text-white font-medium">
                      {detailData.cast.slice(0, 4).map((c) => c.name).join(", ")}
                    </span>
                  </div>
                )}

                {genres.length > 0 && (
                  <div>
                    <span className="text-zinc-500 font-normal">Genres: </span>
                    <span className="text-white font-medium">
                      {genres.map((g) => g.name).join(", ")}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* TV Series Episodes Section - Authentic Netflix Style */}
            {resolvedType === "tv" && validSeasons.length > 0 && (
              <div className="pt-6 border-t border-white/10">
                {/* Header: Title + Season Selector Dropdown */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                  <div>
                    <h3 className="text-lg sm:text-xl font-black text-white tracking-tight">
                      Episodes
                    </h3>
                    {currentSeasonObj?.name && (
                      <p className="text-xs text-zinc-400 mt-0.5">
                        {currentSeasonObj.name} ({currentSeasonObj.episode_count || seasonEpisodes.length} Episodes)
                      </p>
                    )}
                  </div>

                  {validSeasons.length > 1 && (
                    <CustomDropdown
                      id="preview-season-select"
                      value={String(selectedSeason)}
                      options={validSeasons.map((s) => ({
                        value: String(s.season_number),
                        label: s.name || `Season ${s.season_number}`,
                      }))}
                      onChange={(val) => handleSeasonChange(Number(val))}
                      showSearch={false}
                      align="right"
                    />
                  )}
                </div>

                {/* Episodes List */}
                {loadingSeasonEpisodes ? (
                  <div className="space-y-3">
                    {[1, 2, 3, 4].map((i) => (
                      <div key={i} className="flex items-start gap-3 p-3 rounded-lg bg-white/[0.02] border border-white/[0.05] animate-pulse">
                        <div className="w-5 h-5 rounded bg-zinc-800 shrink-0 mt-2" />
                        <div className="w-24 sm:w-28 aspect-video rounded-md bg-zinc-800 shrink-0" />
                        <div className="flex-1 space-y-2 py-1">
                          <div className="w-1/3 h-3.5 bg-zinc-800 rounded" />
                          <div className="w-full h-2.5 bg-zinc-800/60 rounded" />
                          <div className="w-2/3 h-2.5 bg-zinc-800/40 rounded" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : seasonEpisodes.length > 0 ? (
                  <div className="flex flex-col gap-2 sm:gap-2.5">
                    {seasonEpisodes.map((ep) => {
                      const isActive = selectedEpisode === ep.episode_number;
                      const thumb = ep.still_path
                        ? `https://image.tmdb.org/t/p/original${ep.still_path}`
                        : backdropUrl
                        ? `https://image.tmdb.org/t/p/original${backdropUrl}`
                        : null;

                      return (
                        <div
                          key={ep.id || ep.episode_number}
                          onClick={() => handleStartPlay(selectedSeason, ep.episode_number)}
                          className={`group flex items-start gap-3 sm:gap-3.5 p-2.5 sm:p-3 rounded-lg sm:rounded-xl border transition-all cursor-pointer ${
                            isActive
                              ? "bg-white/[0.08] border-red-500/70 shadow-lg shadow-red-950/30"
                              : "bg-white/[0.02] hover:bg-white/[0.06] border-white/[0.06] hover:border-white/[0.16]"
                          }`}
                        >
                          {/* Episode Index */}
                          <span
                            className={`text-sm sm:text-base font-bold shrink-0 w-5 sm:w-7 text-center pt-1.5 sm:pt-2 transition-colors ${
                              isActive ? "text-red-500" : "text-zinc-500 group-hover:text-zinc-300"
                            }`}
                          >
                            {ep.episode_number}
                          </span>

                          {/* 16:9 Thumbnail with Hover Play Button */}
                          <div className="relative w-24 sm:w-32 aspect-video shrink-0 rounded-md sm:rounded-lg overflow-hidden bg-zinc-900 border border-white/10 shadow-sm">
                            {thumb ? (
                              <Image
                                src={thumb}
                                alt={ep.name || `Episode ${ep.episode_number}`}
                                fill
                                sizes="(max-width: 640px) 96px, 128px"
                                className="object-cover group-hover:scale-105 transition-transform duration-300"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-[10px] text-zinc-500 uppercase font-bold">
                                Episode {ep.episode_number}
                              </div>
                            )}

                            {/* Play Overlay */}
                            <div
                              className={`absolute inset-0 flex items-center justify-center bg-black/40 transition-opacity ${
                                isActive ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                              }`}
                            >
                              <div className="w-7 h-7 rounded-full bg-red-600 text-white flex items-center justify-center shadow-lg transform scale-90 group-hover:scale-100 transition-transform">
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                                  <path d="M5 3l14 9-14 9V3z" />
                                </svg>
                              </div>
                            </div>

                            {/* Runtime badge on thumbnail */}
                            {ep.runtime && (
                              <div className="absolute bottom-1 right-1 px-1 py-0.2 rounded text-[9px] font-bold bg-black/85 text-zinc-200">
                                {ep.runtime}m
                              </div>
                            )}
                          </div>

                          {/* Episode Details */}
                          <div className="flex-1 min-w-0 pt-0.5">
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <h4
                                className={`text-xs sm:text-sm font-bold truncate transition-colors ${
                                  isActive ? "text-red-400" : "text-white group-hover:text-red-300"
                                }`}
                              >
                                {ep.name || `Episode ${ep.episode_number}`}
                              </h4>
                              {ep.air_date && (
                                <span className="text-[10px] text-zinc-500 font-medium shrink-0 hidden sm:inline">
                                  {ep.air_date.split("-")[0]}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">
                              {ep.overview || "No description available for this episode."}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  /* Fallback to numbered episodes if TMDB season detail was not yet loaded */
                  <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2">
                    {Array.from({ length: Math.min(episodeCount, 40) }, (_, i) => i + 1).map((ep) => {
                      const isActive = selectedEpisode === ep;
                      return (
                        <button
                          key={ep}
                          type="button"
                          onClick={() => handleStartPlay(selectedSeason, ep)}
                          className={`py-2 rounded text-xs font-bold transition-all cursor-pointer ${
                            isActive
                              ? "bg-red-600 text-white shadow-md scale-105"
                              : "bg-[#282828] hover:bg-[#383838] text-zinc-300 hover:text-white"
                          }`}
                        >
                          EP {ep}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Cast Avatars */}
            {detailData?.cast && detailData.cast.length > 0 && (
              <div className="pt-6 border-t border-white/10">
                <h3 className="text-xs font-bold tracking-[0.2em] text-zinc-400 uppercase mb-4">
                  Cast
                </h3>

                <div className="flex items-start gap-4 sm:gap-5 overflow-x-auto pb-2 scroll-snap-x scrollbar-none" role="list">
                  {detailData.cast.map((actor) => (
                    <div key={actor.id} className="shrink-0 w-20 text-center flex flex-col items-center">
                      <div className="relative w-14 h-14 rounded-full overflow-hidden mb-2 border border-white/15 bg-zinc-800 flex items-center justify-center shadow-md">
                        {actor.profile_path ? (
                          <Image
                            src={img(actor.profile_path, "h632")}
                            alt={actor.name}
                            width={56}
                            height={56}
                            className="w-full h-full object-cover"
                            unoptimized={!actor.profile_path}
                          />
                        ) : (
                          <span className="text-xs text-zinc-400 font-bold">{actor.name.slice(0, 1)}</span>
                        )}
                      </div>
                      <span className="text-xs font-semibold text-white truncate max-w-[80px] block">
                        {actor.name}
                      </span>
                      {actor.character && (
                        <span className="text-[11px] text-zinc-400 truncate max-w-[80px] block mt-0.5">
                          {actor.character}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* More Like This */}
            {detailData?.recommendations && detailData.recommendations.length > 0 && (
              <div className="pt-6 border-t border-white/10">
                <h3 className="text-base font-bold text-white mb-4">
                  More Like This
                </h3>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {detailData.recommendations.map((rec) => (
                    <button
                      key={rec.id}
                      type="button"
                      onClick={() => openPreview(rec, false)}
                      className="group relative rounded-md overflow-hidden bg-[#242424] hover:bg-[#2e2e2e] transition-all text-left cursor-pointer active:scale-98"
                    >
                      <div className="relative aspect-video w-full overflow-hidden bg-zinc-900">
                        {rec.backdrop_path ? (
                          <Image
                            src={`https://image.tmdb.org/t/p/w780${rec.backdrop_path}`}
                            alt={displayTitle(rec)}
                            fill
                            className="object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : rec.poster_path ? (
                          <Image
                            src={`https://image.tmdb.org/t/p/w780${rec.poster_path}`}
                            alt={displayTitle(rec)}
                            fill
                            className="object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : null}
                        <div className="absolute inset-0 bg-gradient-to-t from-[#242424] via-transparent to-transparent" />
                        {rec.vote_average > 0 && (
                          <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded text-[10px] font-bold bg-black/80 text-amber-400">
                            ★ {rec.vote_average.toFixed(1)}
                          </span>
                        )}
                      </div>
                      <div className="p-3">
                        <span className="text-xs font-bold text-white line-clamp-1 group-hover:text-red-400 transition-colors">
                          {displayTitle(rec)}
                        </span>
                        <div className="flex items-center gap-2 mt-1 text-[11px] text-zinc-400">
                          <span>{displayYear(rec) || (rec.media_type === "tv" ? "Series" : "Movie")}</span>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
