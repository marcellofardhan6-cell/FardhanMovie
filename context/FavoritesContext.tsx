"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import { Movie, isTV } from "@/lib/tmdb";
import { useAuth } from "@/context/AuthContext";
import { createClient } from "@/lib/supabase/client";

export interface FavoriteItem {
  id: number;
  title?: string;
  name?: string;
  poster_path: string | null;
  backdrop_path?: string | null;
  vote_average: number;
  vote_count?: number;
  release_date?: string;
  first_air_date?: string;
  media_type?: string;
}

interface FavoritesContextType {
  favorites: FavoriteItem[];
  isFavorite: (id: number | string) => boolean;
  toggleFavorite: (item: FavoriteItem | Movie) => void;
  favoritesCount: number;
  isSyncing: boolean;
}

interface FavoriteRow {
  tmdb_id: number;
  media_type: "movie" | "tv";
  title: string | null;
  name: string | null;
  poster_path: string | null;
  backdrop_path: string | null;
  vote_average: number | null;
  vote_count: number | null;
  release_date: string | null;
  first_air_date: string | null;
  created_at?: string;
}

const FavoritesContext = createContext<FavoritesContextType>({
  favorites: [],
  isFavorite: () => false,
  toggleFavorite: () => {},
  favoritesCount: 0,
  isSyncing: false,
});

const STORAGE_KEY = "fardtv_favorites_v1";
const LEGACY_STORAGE_KEY = "fardhanflix_favorites_v1";

function normalizeMediaType(mediaType?: string): "movie" | "tv" {
  return mediaType === "tv" ? "tv" : "movie";
}

function favoriteKey(id: number, mediaType?: string): string {
  return `${id}:${normalizeMediaType(mediaType)}`;
}

function toFavoriteRow(userId: string, item: FavoriteItem): FavoriteRow & { user_id: string } {
  return {
    user_id: userId,
    tmdb_id: Number(item.id),
    media_type: normalizeMediaType(item.media_type),
    title: item.title ?? null,
    name: item.name ?? null,
    poster_path: item.poster_path ?? null,
    backdrop_path: item.backdrop_path ?? null,
    vote_average: item.vote_average ?? 0,
    vote_count: item.vote_count ?? 0,
    release_date: item.release_date ?? null,
    first_air_date: item.first_air_date ?? null,
  };
}

function fromFavoriteRow(row: FavoriteRow): FavoriteItem {
  return {
    id: row.tmdb_id,
    title: row.title ?? undefined,
    name: row.name ?? undefined,
    poster_path: row.poster_path,
    backdrop_path: row.backdrop_path,
    vote_average: row.vote_average ?? 0,
    vote_count: row.vote_count ?? 0,
    release_date: row.release_date ?? undefined,
    first_air_date: row.first_air_date ?? undefined,
    media_type: row.media_type,
  };
}

function readLocalFavorites(): FavoriteItem[] {
  try {
    const primary = localStorage.getItem(STORAGE_KEY);
    const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
    const merged: FavoriteItem[] = [];
    const seen = new Set<string>();

    for (const raw of [primary, legacy]) {
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) continue;
      for (const item of parsed) {
        if (!item || typeof item.id !== "number") continue;
        const key = favoriteKey(item.id, item.media_type);
        if (!seen.has(key)) {
          seen.add(key);
          merged.push({
            ...item,
            media_type: normalizeMediaType(item.media_type),
          });
        }
      }
    }
    return merged;
  } catch (e) {
    console.error("Failed to load favorites from localStorage:", e);
    return [];
  }
}

export function FavoritesProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [favorites, setFavorites] = useState<FavoriteItem[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const syncedUserIdRef = useRef<string | null>(null);
  const favoritesRef = useRef<FavoriteItem[]>([]);

  useEffect(() => {
    favoritesRef.current = favorites;
  }, [favorites]);

  // Load from localStorage on mount (including legacy key fallback)
  useEffect(() => {
    const localItems = readLocalFavorites();
    setFavorites(localItems);
    favoritesRef.current = localItems;
    setIsLoaded(true);
  }, []);

  // Save to localStorage whenever favorites change (after initial load)
  useEffect(() => {
    if (!isLoaded) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(favorites));
    } catch (e) {
      console.error("Failed to save favorites to localStorage:", e);
    }
  }, [favorites, isLoaded]);

  // Merge guest localStorage favorites with Supabase when user signs in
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
          .from("user_favorites")
          .select(
            "tmdb_id, media_type, title, name, poster_path, backdrop_path, vote_average, vote_count, release_date, first_air_date, created_at"
          )
          .eq("user_id", user.id)
          .order("created_at", { ascending: false });

        if (error) {
          console.error("Failed to fetch cloud favorites:", error.message);
          syncedUserIdRef.current = null;
          return;
        }

        const cloudItems = ((data ?? []) as FavoriteRow[]).map(fromFavoriteRow);
        const cloudKeys = new Set(cloudItems.map((item) => favoriteKey(item.id, item.media_type)));

        // Keep every local/guest favorite that isn't yet in the cloud account
        const localSnapshot = readLocalFavorites();
        const combinedLocal = [
          ...favoritesRef.current,
          ...localSnapshot.filter(
            (l) => !favoritesRef.current.some((c) => favoriteKey(c.id, c.media_type) === favoriteKey(l.id, l.media_type))
          ),
        ];

        const missingInCloud = combinedLocal.filter(
          (item) => !cloudKeys.has(favoriteKey(item.id, item.media_type))
        );

        if (missingInCloud.length > 0) {
          const rowsToInsert = missingInCloud.map((item) => toFavoriteRow(user.id, item));
          const { error: upsertError } = await supabase
            .from("user_favorites")
            .upsert(rowsToInsert, { onConflict: "user_id,tmdb_id,media_type", ignoreDuplicates: true });

          if (upsertError) {
            console.error("Failed to migrate guest favorites to cloud:", upsertError.message);
          }
        }

        if (cancelled) return;

        // Union: local-only items first (preserving what the guest just added) + all cloud items
        const merged = [...missingInCloud, ...cloudItems];
        setFavorites(merged);
        favoritesRef.current = merged;
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
        } catch {
          // ignore storage quota errors
        }
      } finally {
        if (!cancelled) setIsSyncing(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user, isLoaded]);

  const isFavorite = useCallback(
    (id: number | string) => {
      const numId = Number(id);
      return favorites.some((item) => item.id === numId);
    },
    [favorites]
  );

  const toggleFavorite = useCallback(
    (item: FavoriteItem | Movie) => {
      const numId = Number(item.id);
      const resolvedType = normalizeMediaType(
        item.media_type || (isTV(item as Movie) ? "tv" : "movie")
      );
      const exists = favoritesRef.current.some((fav) => fav.id === numId);

      const newItem: FavoriteItem = {
        id: numId,
        title: item.title,
        name: item.name,
        poster_path: item.poster_path,
        backdrop_path: item.backdrop_path,
        vote_average: item.vote_average ?? 0,
        vote_count: item.vote_count ?? 0,
        release_date: item.release_date,
        first_air_date: item.first_air_date,
        media_type: resolvedType,
      };

      setFavorites((prev) => {
        if (prev.some((fav) => fav.id === numId)) {
          return prev.filter((fav) => fav.id !== numId);
        }
        return [newItem, ...prev];
      });

      if (user) {
        const supabase = createClient();
        if (supabase) {
          if (exists) {
            supabase
              .from("user_favorites")
              .delete()
              .eq("user_id", user.id)
              .eq("tmdb_id", numId)
              .then(({ error }: { error: { message: string } | null }) => {
                if (error) console.error("Failed to remove cloud favorite:", error.message);
              });
          } else {
            supabase
              .from("user_favorites")
              .upsert(toFavoriteRow(user.id, newItem), {
                onConflict: "user_id,tmdb_id,media_type",
              })
              .then(({ error }: { error: { message: string } | null }) => {
                if (error) console.error("Failed to save cloud favorite:", error.message);
              });
          }
        }
      }
    },
    [user]
  );

  return (
    <FavoritesContext.Provider
      value={{
        favorites,
        isFavorite,
        toggleFavorite,
        favoritesCount: favorites.length,
        isSyncing,
      }}
    >
      {children}
    </FavoritesContext.Provider>
  );
}

export function useFavorites() {
  return useContext(FavoritesContext);
}
