import { NextRequest, NextResponse } from "next/server";
import { getSeasonEpisodes } from "@/lib/tmdb";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id")?.trim();
  const parsedSeason = parseInt(searchParams.get("season") || "1", 10);
  const season = Number.isFinite(parsedSeason) ? Math.min(200, Math.max(0, parsedSeason)) : 1;

  if (!id || !/^\d+$/.test(id)) {
    return NextResponse.json({ error: "Invalid or missing id parameter" }, { status: 400 });
  }

  try {
    const episodes = await getSeasonEpisodes(id, season);
    return NextResponse.json(
      {
        episodes: (episodes || []).map((ep: any) => ({
          id: ep.id,
          episode_number: ep.episode_number,
          name: ep.name,
          overview: ep.overview,
          still_path: ep.still_path,
          runtime: ep.runtime,
          air_date: ep.air_date,
        })),
      },
      {
        headers: {
          "Cache-Control": "public, max-age=300, s-maxage=900, stale-while-revalidate=1800",
        },
      }
    );
  } catch (error) {
    console.error("Failed to fetch season episodes:", error);
    return NextResponse.json({ episodes: [] });
  }
}
