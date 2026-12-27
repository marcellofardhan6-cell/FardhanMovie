import { NextRequest, NextResponse } from "next/server";
import { getMovieVideos, getTVVideos, findBestTrailer } from "@/lib/tmdb";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id")?.trim();
  const type = searchParams.get("type") === "tv" ? "tv" : "movie";

  if (!id || !/^\d+$/.test(id)) {
    return NextResponse.json({ error: "Invalid or missing id parameter" }, { status: 400 });
  }

  try {
    const videos = type === "tv" ? await getTVVideos(id) : await getMovieVideos(id);
    const trailer = findBestTrailer(videos);

    if (!trailer) {
      return NextResponse.json(
        { trailer: null },
        {
          headers: {
            "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=3600",
          },
        }
      );
    }

    return NextResponse.json(
      {
        trailer: {
          key: trailer.key,
          name: trailer.name,
          site: trailer.site,
        },
      },
      {
        headers: {
          "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=43200",
        },
      }
    );
  } catch (error) {
    console.error("Failed to fetch trailer:", error);
    return NextResponse.json({ error: "Failed to fetch trailer" }, { status: 500 });
  }
}
