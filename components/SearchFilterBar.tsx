"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useTransition, useMemo } from "react";
import CustomDropdown, { DropdownOption } from "@/components/CustomDropdown";

interface Props {
  query: string;
  activeMedia: "all" | "movie" | "tv";
  activeYear?: string;
}

const currentYear = new Date().getFullYear() + 1;
const YEARS = Array.from({ length: 50 }, (_, i) => String(currentYear - i));

export default function SearchFilterBar({ query, activeMedia, activeYear }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const updateSearchParam = useCallback(
    (key: string, value: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (query && !params.get("q")) params.set("q", query);
      if (value && !(key === "media" && value === "all")) {
        params.set(key, value);
      } else if (key === "year" && !value) {
        params.set("year", "all");
      } else {
        params.delete(key);
      }
      startTransition(() => {
        router.push(`/search?${params.toString()}`);
      });
    },
    [router, searchParams, query]
  );

  const yearOptions: DropdownOption[] = useMemo(
    () => [
      { value: "", label: "All Years" },
      ...YEARS.map((y) => ({ value: y, label: y })),
    ],
    []
  );

  const tabs: { key: "all" | "movie" | "tv"; label: string }[] = [
    { key: "all", label: "All" },
    { key: "movie", label: "Movies" },
    { key: "tv", label: "TV Series" },
  ];

  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3 p-3 sm:p-4 rounded-2xl mb-8 bg-[#0a0c12]/90 border border-white/[0.08] shadow-lg relative z-30"
      role="group"
      aria-label="Filter search results"
    >
      <div className="flex items-center gap-1.5" role="tablist" aria-label="Media type">
        {tabs.map((tab) => {
          const isActive = activeMedia === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              disabled={isPending}
              onClick={() => updateSearchParam("media", tab.key)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                isActive
                  ? "bg-red-600 text-white"
                  : "bg-white/[0.04] text-zinc-300 hover:text-white hover:bg-white/[0.08] border border-white/[0.08]"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-2.5">
        <CustomDropdown
          id="search-year"
          value={activeYear ?? ""}
          options={yearOptions}
          onChange={(val) => updateSearchParam("year", val)}
          disabled={isPending}
          searchPlaceholder="Cari tahun..."
          align="right"
        />

        {activeYear && (
          <button
            type="button"
            disabled={isPending}
            onClick={() => updateSearchParam("year", "")}
            className="text-xs font-semibold px-3 py-2 rounded-xl text-zinc-400 hover:text-white bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] transition-colors cursor-pointer"
          >
            Reset Year
          </button>
        )}

        {isPending && (
          <div
            className="w-4 h-4 border-2 border-transparent border-t-red-600 rounded-full animate-spin"
            aria-label="Loading..."
            role="status"
          />
        )}
      </div>
    </div>
  );
}
