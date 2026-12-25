"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "@/context/AuthContext";
import { createClient } from "@/lib/supabase/client";

export interface WatchHistoryItem {
  id: number;
  type: "movie" | "tv";
  title: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  vote_average?: number;
  season?: number;
  episode?: number;
  updatedAt: number;
  currentTime?: number; // Real seconds watched (e.g. 1540 = 25m 40s)
  duration?: number;    // Total duration in seconds (e.g. 7200 = 120m)
  progress?: number;    // Real percentage 0 - 100
}

interface WatchHistoryContextType {
  history: WatchHistoryItem[];
  addHistory: (item: Omit<WatchHistoryItem, "updatedAt">) => void;
  updateProgress: (
    id: number,
    type: "movie" | "tv",
    currentTime: number,
    duration?: number,
    meta?: {
      title?: string;
      poster_path?: string | null;
      backdrop_path?: string | null;
      season?: number;
      episode?: number;
    }
  ) => void;
  getHistoryItem: (
    id: number,
    type: "movie" | "tv",
    season?: number,
    episode?: number
  ) => WatchHistoryItem | undefined;
  removeHistory: (id: number, type: "movie" | "tv") => void;
  clearHistory: () => void;
  isLoaded: boolean;
  isSyncing: boolean;
}

interface WatchHistoryRow {
  tmdb_id: number;
  media_type: "movie" | "tv";
  title: string;
  poster_path: string | null;
  backdrop_path: string | null;
  vote_average: number | null;
  season: number | null;
  episode: number | null;
  current_time_sec: number | null;
  duration_sec: number | null;
  progress: number | null;
  updated_at_ms: number;
}

const WatchHistoryContext = createContext<WatchHistoryContextType>({
  history: [],
  addHistory: () => {},
  updateProgress: () => {},
  getHistoryItem: () => undefined,
  removeHistory: () => {},
  clearHistory: () => {},
  isLoaded: false,
  isSyncing: false,
});

const STORAGE_KEY = "fardtv_watch_history_v1";
const LEGACY_STORAGE_KEY = "fardhanflix_watch_history_v1";
const MAX_HISTORY_ITEMS = 24;

function historyKey(id: number, type: "movie" | "tv"): string {
  return `${id}:${type}`;
}

function toHistoryRow(userId: string, item: WatchHistoryItem): WatchHistoryRow & { user_id: string } {
  return {
    user_id: userId,
    tmdb_id: Number(item.id),
    media_type: item.type,
    title: item.title || "Untitled",
    poster_path: item.poster_path ?? null,
    backdrop_path: item.backdrop_path ?? null,
    vote_average: item.vote_average ?? null,
    season: item.season ?? null,
    episode: item.episode ?? null,
    current_time_sec: item.currentTime !== undefined ? Math.round(item.currentTime) : null,
    duration_sec: item.duration !== undefined ? Math.round(item.duration) : null,
    progress: item.progress ?? null,
    updated_at_ms: item.updatedAt,
  };
}

function fromHistoryRow(row: WatchHistoryRow): WatchHistoryItem {
  return {
    id: row.tmdb_id,
    type: row.media_type === "tv" ? "tv" : "movie",
    title: row.title,
    poster_path: row.poster_path,
    backdrop_path: row.backdrop_path,
    vote_average: row.vote_average ?? undefined,
    season: row.season ?? undefined,
    episode: row.episode ?? undefined,
    currentTime: row.current_time_sec ?? undefined,
    duration: row.duration_sec ?? undefined,
    progress: row.progress ?? undefined,
    updatedAt: Number(row.updated_at_ms) || Date.now(),
  };
}

function readLocalHistory(): WatchHistoryItem[] {
  try {
    if (typeof window === "undefined") return [];
    const primary = localStorage.getItem(STORAGE_KEY);
    const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
    const map = new Map<string, WatchHistoryItem>();

    for (const raw of [primary, legacy]) {
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) continue;
      for (const item of parsed) {
        if (!item || typeof item.id !== "number") continue;
        const type: "movie" | "tv" = item.type === "tv" ? "tv" : "movie";
        const key = historyKey(item.id, type);
        const existing = map.get(key);
        if (!existing || (item.updatedAt || 0) > (existing.updatedAt || 0)) {
          map.set(key, { ...item, type });
        }
      }
    }

    return Array.from(map.values())
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .slice(0, MAX_HISTORY_ITEMS);
  } catch (e) {
    console.error("Failed to load watch history from localStorage:", e);
    return [];
  }
}

export function WatchHistoryProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [history, setHistory] = useState<WatchHistoryItem[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const syncedUserIdRef = useRef<string | null>(null);
  const lastCloudSyncRef = useRef<Map<string, number>>(new Map());
  const historyRef = useRef<WatchHistoryItem[]>([]);

  useEffect(() => {
    historyRef.current = history;
  }, [history]);

  // Sync helper: save to localStorage and broadcast sync event
  const saveToStorage = useCallback((items: WatchHistoryItem[]) => {
    try {
      if (typeof window !== "undefined") {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
        window.dispatchEvent(new Event("fardtv_history_sync"));
      }
    } catch (e) {
      console.error("Failed to save watch history to localStorage:", e);
    }
  }, []);

  const loadFromStorage = useCallback(() => {
    const items = readLocalHistory();
    setHistory(items);
    historyRef.current = items;
  }, []);

  useEffect(() => {
    loadFromStorage();
    setIsLoaded(true);

    const handleSync = () => {
      loadFromStorage();
    };

    window.addEventListener("fardtv_history_sync", handleSync);
    window.addEventListener("storage", handleSync);
    return () => {
      window.removeEventListener("fardtv_history_sync", handleSync);
      window.removeEventListener("storage", handleSync);
    };
  }, [loadFromStorage]);

  // Merge guest localStorage watch history with Supabase when user signs in
  useEffect(() => {
    if (!isLoaded) return;
    if (!user) {
      syncedUserIdRef.current = null;
      return;
    }
    if (syncedUserIdRef.current === user.id) return;

    const supabase = createClient();
    if (!supabase) return;

    let cancelled = false;
    syncedUserIdRef.current = user.id;
    setIsSyncing(true);

    (async () => {
      try {
        const { data, error } = await supabase
          .from("user_watch_history")
          .select(
            "tmdb_id, media_type, title, poster_path, backdrop_path, vote_average, season, episode, current_time_sec, duration_sec, progress, updated_at_ms"
          )
          .eq("user_id", user.id)
          .order("updated_at_ms", { ascending: false })
          .limit(MAX_HISTORY_ITEMS);

        if (error) {
          console.error("Failed to fetch cloud watch history:", error.message);
          syncedUserIdRef.current = null;
          return;
        }

        const cloudItems = ((data ?? []) as WatchHistoryRow[]).map(fromHistoryRow);
        const cloudMap = new Map<string, WatchHistoryItem>();
        for (const item of cloudItems) {
          cloudMap.set(historyKey(item.id, item.type), item);
        }

        const mergedMap = new Map<string, WatchHistoryItem>(cloudMap);
        const localSnapshot = readLocalHistory();
        const toUpload: WatchHistoryItem[] = [];

        for (const localItem of localSnapshot) {
          const key = historyKey(localItem.id, localItem.type);
          const cloudItem = cloudMap.get(key);
          if (!cloudItem || (localItem.updatedAt || 0) > (cloudItem.updatedAt || 0)) {
            mergedMap.set(key, localItem);
            toUpload.push(localItem);
          }
        }

        if (toUpload.length > 0) {
          const rows = toUpload.map((item) => toHistoryRow(user.id, item));
          const { error: upsertError } = await supabase
            .from("user_watch_history")
            .upsert(rows, { onConflict: "user_id,tmdb_id,media_type" });

          if (upsertError) {
            console.error("Failed to migrate guest watch history to cloud:", upsertError.message);
          }
        }

        if (cancelled) return;

        const merged = Array.from(mergedMap.values())
          .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
          .slice(0, MAX_HISTORY_ITEMS);

        setHistory(merged);
        historyRef.current = merged;
        saveToStorage(merged);
      } finally {
        if (!cancelled) setIsSyncing(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user, isLoaded, saveToStorage]);

  const upsertCloudItem = useCallback(
    (item: WatchHistoryItem, throttleMs = 0) => {
      if (!user) return;
      const key = historyKey(item.id, item.type);
      const now = Date.now();
      const lastSent = lastCloudSyncRef.current.get(key) ?? 0;
      if (throttleMs > 0 && now - lastSent < throttleMs) return;

      const supabase = createClient();
      if (!supabase) return;

      lastCloudSyncRef.current.set(key, now);
      supabase
        .from("user_watch_history")
        .upsert(toHistoryRow(user.id, item), { onConflict: "user_id,tmdb_id,media_type" })
        .then(({ error }: { error: { message: string } | null }) => {
          if (error) console.error("Failed to sync watch history item:", error.message);
        });
    },
    [user]
  );

  const addHistory = useCallback(
    (item: Omit<WatchHistoryItem, "updatedAt">) => {
      let createdItem: WatchHistoryItem | null = null;
      setHistory((prev) => {
        const existing = prev.find(
          (e) => e.id === item.id && e.type === item.type
        );
        const filtered = prev.filter(
          (e) => !(e.id === item.id && e.type === item.type)
        );
        const newItem: WatchHistoryItem = {
          ...existing,
          ...item,
          updatedAt: Date.now(),
        };
        createdItem = newItem;
        const updated = [newItem, ...filtered].slice(0, MAX_HISTORY_ITEMS);
        saveToStorage(updated);
        return updated;
      });

      if (createdItem) {
        upsertCloudItem(createdItem);
      }
    },
    [saveToStorage, upsertCloudItem]
  );

  const updateProgress = useCallback(
    (
      id: number,
      type: "movie" | "tv",
      currentTime: number,
      duration?: number,
      meta?: {
        title?: string;
        poster_path?: string | null;
        backdrop_path?: string | null;
        season?: number;
        episode?: number;
      }
    ) => {
      let changedItem: WatchHistoryItem | null = null;
      setHistory((prev) => {
        const existing = prev.find((e) => e.id === id && e.type === type);
        // Throttle: don't re-render if difference is less than 4 seconds
        if (
          existing &&
          existing.currentTime !== undefined &&
          Math.abs(currentTime - existing.currentTime) < 4
        ) {
          return prev;
        }

        const effectiveDuration = duration && duration > 0 ? duration : existing?.duration;
        const progress =
          effectiveDuration && effectiveDuration > 0
            ? Math.min(100, Math.max(1, Math.round((currentTime / effectiveDuration) * 100)))
            : existing?.progress || 1;

        const updatedItem: WatchHistoryItem = {
          id,
          type,
          title: meta?.title || existing?.title || "Untitled",
          poster_path: meta?.poster_path !== undefined ? meta.poster_path : existing?.poster_path,
          backdrop_path: meta?.backdrop_path !== undefined ? meta.backdrop_path : existing?.backdrop_path,
          season: meta?.season !== undefined ? meta.season : existing?.season,
          episode: meta?.episode !== undefined ? meta.episode : existing?.episode,
          currentTime: Math.round(currentTime),
          duration: effectiveDuration ? Math.round(effectiveDuration) : undefined,
          progress,
          updatedAt: Date.now(),
        };

        changedItem = updatedItem;
        const filtered = prev.filter((e) => !(e.id === id && e.type === type));
        const updated = [updatedItem, ...filtered].slice(0, MAX_HISTORY_ITEMS);
        saveToStorage(updated);
        return updated;
      });

      if (changedItem) {
        // Throttle cloud progress writes to every 12 seconds to stay light on Supabase
        upsertCloudItem(changedItem, 12000);
      }
    },
    [saveToStorage, upsertCloudItem]
  );

  const getHistoryItem = useCallback(
    (id: number, type: "movie" | "tv", season?: number, episode?: number) => {
      return history.find((e) => {
        if (e.id !== id || e.type !== type) return false;
        if (type === "tv" && (season !== undefined || episode !== undefined)) {
          if (season !== undefined && e.season !== season) return false;
          if (episode !== undefined && e.episode !== episode) return false;
        }
        return true;
      });
    },
    [history]
  );

  const removeHistory = useCallback(
    (id: number, type: "movie" | "tv") => {
      setHistory((prev) => {
        const updated = prev.filter((existing) => !(existing.id === id && existing.type === type));
        saveToStorage(updated);
        return updated;
      });

      if (user) {
        const supabase = createClient();
        if (supabase) {
          supabase
            .from("user_watch_history")
            .delete()
            .eq("user_id", user.id)
            .eq("tmdb_id", id)
            .eq("media_type", type)
            .then(({ error }: { error: { message: string } | null }) => {
              if (error) console.error("Failed to remove cloud watch history:", error.message);
            });
        }
      }
    },
    [saveToStorage, user]
  );

  const clearHistory = useCallback(() => {
    setHistory([]);
    saveToStorage([]);

    if (user) {
      const supabase = createClient();
      if (supabase) {
        supabase
          .from("user_watch_history")
          .delete()
          .eq("user_id", user.id)
          .then(({ error }: { error: { message: string } | null }) => {
            if (error) console.error("Failed to clear cloud watch history:", error.message);
          });
      }
    }
  }, [saveToStorage, user]);

  return (
    <WatchHistoryContext.Provider
      value={{
        history,
        addHistory,
        updateProgress,
        getHistoryItem,
        removeHistory,
        clearHistory,
        isLoaded,
        isSyncing,
      }}
    >
      {children}
    </WatchHistoryContext.Provider>
  );
}

export function useWatchHistory() {
  return useContext(WatchHistoryContext);
}
