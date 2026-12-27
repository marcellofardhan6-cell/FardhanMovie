import { NextRequest, NextResponse } from "next/server";
import {
  getMovieDetailBundle,
  getTVDetailBundle,
  displayYear,
  Genre,
} from "@/lib/tmdb";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id")?.trim();
  const type = searchParams.get("type") === "tv" ? "tv" : "movie";
  const parsedSeason = parseInt(searchParams.get("season") || "1", 10);
  const requestedSeason = Number.isFinite(parsedSeason) ? Math.min(200, Math.max(0, parsedSeason)) : 1;

  if (!id || !/^\d+$/.test(id)) {
    return NextResponse.json({ error: "Invalid or missing id parameter" }, { status: 400 });
  }

  try {
    const bundle: any =
      type === "tv"
        ? await getTVDetailBundle(id, requestedSeason)
        : await getMovieDetailBundle(id);

    const credits = bundle.credits || { cast: [] };
    const recs = bundle.recommendations || { results: [] };
    const seasonData = type === "tv" ? bundle[`season/${requestedSeason}`] : null;
    const episodes = Array.isArray(seasonData?.episodes) ? seasonData.episodes : [];

    const runtime =
      type === "movie" && bundle.runtime
        ? `${Math.floor(bundle.runtime / 60)}h ${bundle.runtime % 60}m`
        : bundle.number_of_seasons
        ? `${bundle.number_of_seasons} Season${bundle.number_of_seasons > 1 ? "s" : ""}`
        : null;

    const isAnime =
      Boolean(bundle.genres?.some((g: Genre) => g.id === 16)) &&
      Boolean(
        bundle.origin_country?.includes("JP") ||
        bundle.original_language === "ja" ||
        bundle.production_countries?.some((c: { iso_3166_1?: string }) => c.iso_3166_1 === "JP")
      );

    return NextResponse.json(
      {
        id: bundle.id,
        title: bundle.title || bundle.name || "Untitled",
        tagline: bundle.tagline || null,
        poster_path: bundle.poster_path,
        backdrop_path: bundle.backdrop_path,
        vote_average: bundle.vote_average,
        runtime,
        year: displayYear(bundle),
        genres: bundle.genres || [],
        overview: bundle.overview,
        isAnime,
        seasons: bundle.seasons || [],
        episodes: episodes.map((ep: any) => ({
          id: ep.id,
          episode_number: ep.episode_number,
          name: ep.name,
          overview: ep.overview,
          still_path: ep.still_path,
          runtime: ep.runtime,
          air_date: ep.air_date,
        })),
        recommendations: (recs.results || []).slice(0, 6),
        cast: (credits.cast || []).slice(0, 15).map((c: any) => ({
          id: c.id,
          name: c.name,
          character: c.character,
          profile_path: c.profile_path,
        })),
      },
      {
        headers: {
          "Cache-Control":
            type === "tv"
              ? "public, max-age=300, s-maxage=900, stale-while-revalidate=1800"
              : "public, max-age=300, s-maxage=1800, stale-while-revalidate=900",
        },
      }
    );
  } catch (error) {
    console.error("Failed to fetch detail:", error);
    return NextResponse.json({ error: "Failed to fetch detail" }, { status: 500 });
  }
}
