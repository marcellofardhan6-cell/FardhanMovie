import { searchTMDB } from "@/lib/tmdb";
import InfiniteMovieGrid from "@/components/InfiniteMovieGrid";
import SearchFilterBar from "@/components/SearchFilterBar";
import { Suspense } from "react";
import type { Metadata } from "next";

export const revalidate = 300;

interface Props {
  searchParams: Promise<{ q?: string; media?: string; year?: string }>;
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const params = await searchParams;
  return { title: params.q ? `Results for "${params.q}"` : "Search" };
}

export default async function SearchPage({ searchParams }: Props) {
  const params = await searchParams;
  const query = params.q?.trim() ?? "";
  const mediaParam = params.media === "movie" || params.media === "tv" ? params.media : "all";
  const rawYearParam = params.year?.trim() || undefined;
  const ignoreParsedYear = rawYearParam === "all";
  const yearParam = ignoreParsedYear ? undefined : rawYearParam;

  if (!query) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-28 pb-20">
        <h1 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight mb-8">
          Search Movies &amp; TV Series
        </h1>
        <div className="flex flex-col items-center justify-center py-24 rounded-2xl bg-[#0c0e17] border border-white/[0.08] text-center px-4">
          <div className="w-12 h-12 rounded-full bg-white/[0.04] border border-white/[0.08] flex items-center justify-center mb-4 text-zinc-400">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.35-4.35" />
            </svg>
          </div>
          <p className="text-base font-bold text-white mb-1">
            Find Your Favorite Titles
          </p>
          <p className="text-xs text-zinc-400 max-w-sm">
            Type a title like &ldquo;secret 2026&rdquo; or use TMDB syntax like &ldquo;secret y:2026&rdquo;.
          </p>
        </div>
      </div>
    );
  }

  const data = await searchTMDB(query, {
    type: mediaParam,
    page: 1,
    year: yearParam,
    ignoreParsedYear,
  }).catch(() => ({
    results: [],
    total_pages: 0,
    total_results: 0,
    page: 1,
    parsed: { raw: query, cleanQuery: query, titleWithYear: query, year: undefined },
  }));
  const items = data.results || [];
  const effectiveYear = ignoreParsedYear ? undefined : (yearParam || data.parsed.year);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-28 pb-20">
      <div className="mb-6">
        <h1 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
          Search results for &ldquo;{query}&rdquo;
        </h1>
        <p className="text-xs text-zinc-400 mt-1.5">
          {data.total_results > 0
            ? `Found ${data.total_results.toLocaleString("en-US")} matching titles${effectiveYear ? ` (filtered by ${effectiveYear})` : ""}.`
            : "Try searching with a shorter title or clearing the year filter."}
        </p>
      </div>

      <Suspense>
        <SearchFilterBar query={query} activeMedia={mediaParam} activeYear={effectiveYear} />
      </Suspense>

      <InfiniteMovieGrid
        initialItems={items}
        totalPages={data.total_pages || 1}
        catalogParams={{
          type: "search",
          q: query,
          media: mediaParam,
          year: ignoreParsedYear ? "all" : effectiveYear,
        }}
        emptyTitle={`No results found for "${query}"`}
        emptySubtitle="Please check your spelling, remove extra platform keywords, or adjust the year filter."
      />
    </div>
  );
}
