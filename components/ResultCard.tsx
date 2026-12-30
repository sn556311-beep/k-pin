"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Bookmark,
  Check,
  ChevronDown,
  Compass,
  Copy,
  Loader2,
  MapPin,
  Navigation,
  Plus,
  Sparkles,
} from "lucide-react";
import {
  buildNaverAppUrl,
  buildNaverWebUrl,
  buildNearbyFoodLinks,
  buildNearbySpotMapUrl,
  isGenericArea,
} from "@/lib/naver-links";
import { isPlaceAlreadySaved } from "@/lib/storage";
import { trackNaverMapClick, trackNearbyFoodClick } from "@/lib/analytics";
import type {
  ApiErrorResponse,
  ExploreAreaResponse,
  NearbyRecommendation,
  RecommendationCategory,
  ResolvedPlace,
  SavedPin,
} from "@/lib/types";

interface ResultCardProps {
  place: ResolvedPlace;
  isSaved: boolean;
  savedPins: SavedPin[];
  onSavePin: (place: ResolvedPlace) => void;
  onNotify: (message: string) => void;
}

function resolveAreaLabels(place: ResolvedPlace): {
  koreanArea: string;
  englishArea: string;
} {
  let koreanArea = place.koreanArea?.trim() ?? "";
  let englishArea = place.englishArea?.trim() ?? "";

  if ((!koreanArea || !englishArea) && place.area) {
    const match = place.area.trim().match(/^([^(]+?)\s*\(([^)]+)\)\s*$/);
    if (match) {
      if (!koreanArea) koreanArea = match[1].trim();
      if (!englishArea) englishArea = match[2].trim();
    }
  }

  return {
    koreanArea,
    englishArea: englishArea || "South Korea",
  };
}

function getCategoryBadgeClasses(category: RecommendationCategory): string {
  switch (category) {
    case "Food":
      return "border-[#03C75A]/30 bg-[#03C75A]/10 text-[#03C75A]";
    case "Cafe":
      return "border-indigo-400/30 bg-indigo-500/10 text-indigo-300";
    default:
      return "border-white/[0.12] bg-white/[0.05] text-[#F3F4F6]";
  }
}

export function ResultCard({
  place,
  isSaved,
  savedPins,
  onSavePin,
  onNotify,
}: ResultCardProps) {
  const [copied, setCopied] = useState(false);

  // Expandable Nearby Explore Drawer state
  const [isExploreOpen, setIsExploreOpen] = useState(false);
  const [isLoadingExplore, setIsLoadingExplore] = useState(false);
  const [exploreSpots, setExploreSpots] = useState<
    NearbyRecommendation[] | null
  >(null);
  const [exploreError, setExploreError] = useState<string | null>(null);

  // Reset drawer state when resolved destination changes
  useEffect(() => {
    setIsExploreOpen(false);
    setIsLoadingExplore(false);
    setExploreSpots(null);
    setExploreError(null);
  }, [place.koreanName, place.searchQuery, place.area]);

  const naverAppUrl = buildNaverAppUrl(place);
  const naverWebUrl = buildNaverWebUrl(place);

  const { koreanArea, englishArea } = resolveAreaLabels(place);
  const nearbyFood = buildNearbyFoodLinks(koreanArea, place.koreanName);
  const hasSpecificEnglishArea = !isGenericArea(englishArea);
  const displayEnglishArea = hasSpecificEnglishArea ? englishArea : "Nearby";

  const analyticsAreaLabel = hasSpecificEnglishArea
    ? englishArea
    : place.englishName || "Seoul";

  const viewAllNaverUrl = !nearbyFood.disabled
    ? nearbyFood.webUrl
    : `https://m.map.naver.com/search2/search.naver?query=${encodeURIComponent(
        `${koreanArea || place.koreanName} 맛집 카페`
      )}`;

  const isDirectEchoQuery =
    place.englishName.trim().toLowerCase() ===
    place.koreanName.trim().toLowerCase();

  const hasExactCoords =
    typeof place.lat === "number" && typeof place.lng === "number";

  const handleCopyKoreanName = async () => {
    try {
      await navigator.clipboard.writeText(place.koreanName);
      setCopied(true);
      onNotify("Copied Korean name");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify("Select the Korean text to copy manually.");
    }
  };

  const fetchNearbyRecommendations = async () => {
    setIsLoadingExplore(true);
    setExploreError(null);

    try {
      const response = await fetch("/api/explore-area", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          koreanArea,
          englishArea: hasSpecificEnglishArea ? englishArea : "Seoul",
          excludeKoreanName: place.koreanName,
          placeEnglishName: place.englishName,
        }),
      });

      const data = (await response.json()) as
        | ExploreAreaResponse
        | ApiErrorResponse;

      if (!response.ok) {
        const err = data as ApiErrorResponse;
        setExploreError(
          err.message || "Couldn't load nearby recommendations right now."
        );
        return;
      }

      const payload = data as ExploreAreaResponse;
      setExploreSpots(payload.spots);
    } catch {
      setExploreError("Connection interrupted while loading nearby spots.");
    } finally {
      setIsLoadingExplore(false);
    }
  };

  const handleToggleExplore = () => {
    const nextOpen = !isExploreOpen;
    setIsExploreOpen(nextOpen);

    if (nextOpen) {
      trackNearbyFoodClick(analyticsAreaLabel);
      if (exploreSpots === null && !isLoadingExplore) {
        void fetchNearbyRecommendations();
      }
    }
  };

  const handleSaveRecommendedSpot = (spot: NearbyRecommendation) => {
    const spotAsPlace: ResolvedPlace = {
      koreanName: spot.koreanName,
      englishName: spot.englishName,
      area: spot.area,
      koreanArea: spot.koreanArea,
      englishArea: spot.englishArea,
      searchQuery: spot.searchQuery,
      lat: null,
      lng: null,
    };
    onSavePin(spotAsPlace);
  };

  return (
    <section
      aria-label="Resolved Korean Place"
      className="mt-4 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#18191C]"
    >
      {/* Top Status & Preview Mode Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-white/[0.02] px-4 py-2.5">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#F3F4F6]">
          <span
            className="h-1.5 w-1.5 rounded-full bg-[#03C75A]"
            aria-hidden="true"
          />
          Matched Destination
        </span>

        <div className="flex items-center gap-2">
          {place.isPreviewMode && (
            <span className="inline-flex items-center gap-1 rounded-full border border-indigo-400/25 bg-indigo-500/10 px-2.5 py-0.5 text-[11px] font-medium text-indigo-300">
              <Sparkles
                className="h-3 w-3 shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              Preview Mode (API key pending)
            </span>
          )}

          {!place.isPreviewMode && hasExactCoords && (
            <span className="text-[11px] font-medium uppercase tracking-[0.05em] tabular-nums text-[#9CA3AF]">
              GPS Verified
            </span>
          )}
        </div>
      </div>

      {/* Main Destination Body */}
      <div className="px-4 pt-3.5 pb-3">
        <p className="text-[13.5px] font-medium text-[#9CA3AF]">
          {isDirectEchoQuery ? "Direct Naver Map Search" : place.englishName}
        </p>

        <div className="mt-1 flex items-start justify-between gap-3">
          <h2 className="text-[22px] leading-[1.26] font-bold tracking-[-0.02em] text-[#F3F4F6] break-words">
            {place.koreanName}
          </h2>

          <button
            type="button"
            onClick={handleCopyKoreanName}
            aria-label="Copy Korean place name"
            className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium transition active:scale-[0.99] ${
              copied
                ? "border-[#03C75A]/40 bg-[#03C75A]/10 text-[#F3F4F6]"
                : "border-white/[0.1] bg-[#1E1F23] text-[#F3F4F6] hover:border-white/[0.18] hover:bg-white/[0.06]"
            }`}
          >
            {copied ? (
              <>
                <Check
                  className="h-3.5 w-3.5 text-[#03C75A]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy
                  className="h-3.5 w-3.5 text-[#9CA3AF]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>

        {/* Perforated Area Strip */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-white/[0.08] pt-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#1E1F23] px-2.5 py-1 text-[12px] font-medium text-[#F3F4F6]">
            <MapPin
              className="h-3.5 w-3.5 shrink-0 text-[#03C75A]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>{place.area}</span>
          </span>

          {hasExactCoords && place.isPreviewMode && (
            <span className="text-[11px] font-medium uppercase tracking-[0.05em] tabular-nums text-[#9CA3AF]">
              GPS Pin Ready
            </span>
          )}
        </div>

        {/* Korean Road Address from Kakao Local */}
        {place.roadAddress && (
          <p className="mt-2.5 rounded-xl border border-white/[0.06] bg-[#131417] px-3 py-2 text-[12px] leading-relaxed text-[#9CA3AF]">
            <span className="text-[#6B7280]">Road address · </span>
            <span className="font-medium text-[#F3F4F6]">
              {place.roadAddress}
            </span>
          </p>
        )}

        {/* Optional Note */}
        {place.note && (
          <p className="mt-2.5 rounded-xl border border-white/[0.06] bg-[#131417] px-3 py-2 text-[12px] leading-relaxed text-[#9CA3AF]">
            {place.note}
          </p>
        )}

        {/* Low Confidence Notice */}
        {place.confidence === "low" && (
          <div
            role="status"
            className="mt-2.5 flex items-start gap-2 rounded-xl border border-amber-400/20 bg-amber-500/[0.06] p-2.5 text-[12.5px] text-[#F3F4F6]"
          >
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-400"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <p className="leading-relaxed text-[#9CA3AF]">
              Approximate match from limited text. Confirm storefront photos in
              Naver Map before heading out.
            </p>
          </div>
        )}
      </div>

      {/* Above-the-Fold Action Hierarchy:
          1. 50/50 split row: Open App (#03C75A) + Open Web ↗
          2. Helper caption: "No Naver Map app? Use Open Web."
          3. Prominent full-width Explore CTA + expandable drawer
          4. Full-width subtle outline Save place button */}
      <div className="space-y-2.5 px-4 pb-4">
        <div>
          <div className="grid grid-cols-2 gap-2.5">
            <a
              href={naverAppUrl}
              onClick={() => trackNaverMapClick("app", "result_card")}
              className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-[#03C75A] px-3 text-[14px] font-semibold text-white transition hover:bg-[#02B350] active:scale-[0.99]"
            >
              <Navigation
                className="h-4 w-4 shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>Open App</span>
            </a>

            <a
              href={naverWebUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackNaverMapClick("web", "result_card")}
              className="flex h-11 items-center justify-center gap-1 rounded-xl border border-white/[0.12] bg-[#1E1F23] px-3 text-[14px] font-medium text-[#F3F4F6] transition hover:border-white/[0.22] hover:bg-white/[0.06] active:scale-[0.99]"
            >
              <span>Open Web ↗</span>
            </a>
          </div>

          <p className="mt-1.5 text-center text-[11.5px] text-[#9CA3AF]">
            No Naver Map app? Use Open Web.
          </p>
        </div>

        {/* Prominent Full-Width Explore CTA + Expandable Drawer */}
        <div
          className={`overflow-hidden rounded-xl border transition shadow-sm ${
            isExploreOpen
              ? "border-violet-300 bg-[#131417]"
              : "border-violet-200 hover:border-violet-300"
          }`}
        >
          <button
            type="button"
            aria-expanded={isExploreOpen}
            onClick={handleToggleExplore}
            className={`flex min-h-[44px] w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left transition active:scale-[0.99] ${
              isExploreOpen
                ? "bg-violet-100 text-violet-950"
                : "bg-violet-50/95 text-violet-950 hover:bg-violet-100"
            }`}
          >
            <span className="flex min-w-0 items-center gap-2">
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-violet-100 text-violet-700">
                <Compass
                  className="h-3.5 w-3.5"
                  strokeWidth={2}
                  aria-hidden="true"
                />
              </span>
              <span className="truncate text-[13.5px] font-bold">
                Explore {displayEnglishArea} · Food, Cafes &amp; Spots
              </span>
            </span>

            <ChevronDown
              className={`h-4 w-4 shrink-0 text-violet-700 transition-transform duration-200 ${
                isExploreOpen ? "rotate-180" : ""
              }`}
              strokeWidth={2}
              aria-hidden="true"
            />
          </button>

          {isExploreOpen && (
            <div className="border-t border-white/[0.08] px-3.5 py-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#9CA3AF]">
                  Curated Around {displayEnglishArea}
                </span>
                <span className="text-[11px] text-[#6B7280]">
                  Food · Cafes · Spots
                </span>
              </div>

              {isLoadingExplore ? (
                <div className="flex items-center justify-center gap-2 py-5 text-[13px] text-[#9CA3AF]">
                  <Loader2
                    className="h-4 w-4 animate-spin text-indigo-400"
                    strokeWidth={1.75}
                  />
                  <span>Finding nearby spots in {displayEnglishArea}...</span>
                </div>
              ) : exploreError ? (
                <div className="mt-2.5 rounded-xl border border-white/[0.08] bg-[#18191C] p-3 text-[12.5px] text-[#9CA3AF]">
                  <p>{exploreError}</p>
                  <button
                    type="button"
                    onClick={() => void fetchNearbyRecommendations()}
                    className="mt-2 inline-flex h-7 items-center rounded-lg border border-white/[0.1] bg-[#1E1F23] px-2.5 text-[12px] font-medium text-[#F3F4F6] hover:bg-white/[0.06]"
                  >
                    Try again
                  </button>
                </div>
              ) : exploreSpots && exploreSpots.length > 0 ? (
                <ul className="mt-2.5 divide-y divide-white/[0.06] overflow-hidden rounded-xl border border-white/[0.08] bg-[#18191C]">
                  {exploreSpots.map((spot) => {
                    const spotSaved = isPlaceAlreadySaved(savedPins, spot);
                    const spotMapUrl = buildNearbySpotMapUrl(
                      spot.koreanArea || koreanArea,
                      spot.koreanName
                    );

                    return (
                      <li key={spot.koreanName} className="p-3">
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.05em] ${getCategoryBadgeClasses(
                                  spot.category
                                )}`}
                              >
                                {spot.category}
                              </span>
                              <span className="truncate text-[13.5px] font-bold text-[#F3F4F6]">
                                {spot.englishName}
                              </span>
                            </div>

                            <p className="mt-0.5 truncate text-[13px] font-semibold text-[#9CA3AF]">
                              {spot.koreanName}
                            </p>

                            <p className="mt-0.5 text-[12px] leading-snug text-[#6B7280]">
                              {spot.vibeTag}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
                            <button
                              type="button"
                              disabled={spotSaved}
                              onClick={() => handleSaveRecommendedSpot(spot)}
                              aria-label={`Save ${spot.englishName}`}
                              className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11.5px] font-medium transition ${
                                spotSaved
                                  ? "cursor-default border-[#03C75A]/35 bg-[#03C75A]/10 text-[#F3F4F6]"
                                  : "border-white/[0.1] bg-[#1E1F23] text-[#F3F4F6] hover:border-white/[0.2] hover:bg-white/[0.06] active:scale-[0.99]"
                              }`}
                            >
                              {spotSaved ? (
                                <>
                                  <Check
                                    className="h-3 w-3 text-[#03C75A]"
                                    strokeWidth={2}
                                    aria-hidden="true"
                                  />
                                  <span>Saved</span>
                                </>
                              ) : (
                                <>
                                  <Plus
                                    className="h-3 w-3 text-[#9CA3AF]"
                                    strokeWidth={2}
                                    aria-hidden="true"
                                  />
                                  <span>Save</span>
                                </>
                              )}
                            </button>

                            <a
                              href={spotMapUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() =>
                                trackNearbyFoodClick(analyticsAreaLabel)
                              }
                              aria-label={`Open ${spot.englishName} on Naver Map`}
                              className="inline-flex h-7 items-center gap-0.5 rounded-lg border border-white/[0.1] bg-[#1E1F23] px-2 text-[11.5px] font-medium text-[#F3F4F6] transition hover:border-[#03C75A]/50 hover:text-[#03C75A] active:scale-[0.99]"
                            >
                              <span>Map</span>
                              <ArrowUpRight
                                className="h-3 w-3 text-[#9CA3AF]"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                            </a>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : null}

              <div className="mt-3 flex justify-end">
                <a
                  href={viewAllNaverUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackNearbyFoodClick(analyticsAreaLabel)}
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-indigo-300 transition hover:text-indigo-200"
                >
                  <span>View all in Naver Map ↗</span>
                </a>
              </div>
            </div>
          )}
        </div>

        {/* Full-Width Subtle Outline Save Place Button */}
        <button
          type="button"
          onClick={() => {
            if (!isSaved) {
              onSavePin(place);
            }
          }}
          disabled={isSaved}
          className={`flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border text-[13px] font-medium transition ${
            isSaved
              ? "cursor-default border-[#03C75A]/30 bg-[#03C75A]/[0.07] text-[#F3F4F6]"
              : "border-white/[0.1] bg-transparent text-[#9CA3AF] hover:border-white/[0.18] hover:bg-white/[0.04] hover:text-[#F3F4F6] active:scale-[0.99]"
          }`}
        >
          {isSaved ? (
            <>
              <Check
                className="h-3.5 w-3.5 shrink-0 text-[#03C75A]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>Saved to places</span>
            </>
          ) : (
            <>
              <Bookmark
                className="h-3.5 w-3.5 shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>Save place</span>
            </>
          )}
        </button>
      </div>
    </section>
  );
}
