import { NextResponse } from "next/server";
import { searchTMDB } from "@/lib/tmdb";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim().toLowerCase().slice(0, 100);

  if (!q || q.length < 2) {
    return NextResponse.json(
      { results: [] },
      { headers: { "Cache-Control": "public, max-age=60, s-maxage=300" } }
    );
  }

  try {
    const data = await searchTMDB(q, { type: "all", page: 1 });
    const movies = (data.results || []).filter((item) => item.media_type === "movie");
    const tv = (data.results || []).filter((item) => item.media_type === "tv");

    // Interleave movies and TV evenly so neither media type crowds out the other in autocomplete
    const balanced: typeof movies = [];
    const maxLen = Math.max(movies.length, tv.length);
    for (let i = 0; i < maxLen && balanced.length < 12; i++) {
      if (movies[i] && balanced.length < 12) balanced.push(movies[i]);
      if (tv[i] && balanced.length < 12) balanced.push(tv[i]);
    }

    const results = balanced.map((item) => ({
      id: item.id,
      title: item.title || item.name || "Untitled",
      poster_path: item.poster_path,
      backdrop_path: item.backdrop_path,
      media_type: item.media_type === "tv" ? "tv" : "movie",
      release_date: item.release_date || item.first_air_date || "",
      vote_average: item.vote_average ?? 0,
    }));

    return NextResponse.json(
      { results },
      {
        headers: {
          "Cache-Control": "public, max-age=120, s-maxage=300, stale-while-revalidate=600",
        },
      }
    );
  } catch (error) {
    console.error("Live search error:", error);
    return NextResponse.json({ results: [] }, { status: 500 });
  }
}
