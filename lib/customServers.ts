/**
 * Dedicated high-speed streaming CDN sources (e.g. AbyssPlayer from Ngefilm/LK21)
 * Mapped by TMDB ID.
 */
export const DEDICATED_ABYSS_SOURCES: Record<string, string> = {
  // 402 Rumah Sakit Angker Korea (2026) - Server 2 Ngefilm (AbyssPlayer)
  "1475375": "https://player.abyssplayer.com/cXnpCNkuF",
  // Children of Heaven (2026) - Server 2 Ngefilm (AbyssPlayer)
  "1415360": "https://player.abyssplayer.com/lDmP5lEtv",
};

/**
 * Resolves the streaming URL for Server 6 (AbyssPlayer / High-speed Asia CDN)
 */
export function getAbyssServerUrl(
  tmdbId: string | number,
  type: "movie" | "tv",
  season: number = 1,
  episode: number = 1
): string {
  const idStr = String(tmdbId);

  // If a direct AbyssPlayer link is configured, return it directly
  if (DEDICATED_ABYSS_SOURCES[idStr]) {
    return DEDICATED_ABYSS_SOURCES[idStr];
  }

  // Fallback backup server for titles without a direct Abyss hash
  return type === "tv"
    ? `https://vidlink.pro/tv/${idStr}/${season}/${episode}?primaryColor=e50914&secondaryColor=12141a&iconColor=e50914&autoplay=true`
    : `https://vidlink.pro/movie/${idStr}?primaryColor=e50914&secondaryColor=12141a&iconColor=e50914&autoplay=true`;
}
