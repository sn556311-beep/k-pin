const DEFAULT_APP_DOMAIN = "kpin.vercel.app";

const GENERIC_AREA_VALUES = new Set([
  "",
  "south korea",
  "korea",
  "republic of korea",
  "대한민국",
  "한국",
  "대한민국 (south korea)",
  "unknown",
  "n/a",
]);

export function getAppDomain(): string {
  const configured = process.env.NEXT_PUBLIC_APP_DOMAIN?.trim();
  return configured || DEFAULT_APP_DOMAIN;
}

export function isGenericArea(area: string | undefined | null): boolean {
  const raw = (area ?? "").trim();
  if (!raw) return true;
  if (GENERIC_AREA_VALUES.has(raw.toLowerCase())) return true;

  const withoutParens = raw.replace(/\([^)]*\)/g, "").trim().toLowerCase();
  return GENERIC_AREA_VALUES.has(withoutParens);
}

/**
 * Builds an iOS Safari-safe `nmap://` custom scheme deep link for Naver Map App.
 * Important: Render directly as `<a href={...}>` with NO JS timeout auto-fallback.
 */
export function buildNaverAppUrl(place: {
  koreanName: string;
  searchQuery: string;
  lat?: number | null;
  lng?: number | null;
}): string {
  const appDomain = getAppDomain();
  const hasCoords =
    typeof place.lat === "number" &&
    Number.isFinite(place.lat) &&
    typeof place.lng === "number" &&
    Number.isFinite(place.lng);

  if (hasCoords) {
    return `nmap://place?lat=${place.lat}&lng=${place.lng}&name=${encodeURIComponent(
      place.koreanName
    )}&appname=${appDomain}`;
  }

  const query = place.searchQuery?.trim() || place.koreanName.trim();
  return `nmap://search?query=${encodeURIComponent(query)}&appname=${appDomain}`;
}

/**
 * Builds the Naver Map Mobile Web search URL (`Open Web`).
 */
export function buildNaverWebUrl(place: {
  koreanName: string;
  searchQuery: string;
}): string {
  const query = place.searchQuery?.trim() || place.koreanName.trim();
  return `https://m.map.naver.com/search2/search.naver?query=${encodeURIComponent(
    query
  )}`;
}

export interface NearbyFoodLinks {
  appUrl: string;
  webUrl: string;
  query: string;
  disabled: boolean;
  usedFallback: boolean;
}

/**
 * Builds Naver Map App (`nmap://search`) and Mobile Web (`m.map.naver.com/search2/search.naver`)
 * links for exploring nearby top-rated food spots (`<area> 맛집`).
 * If `koreanArea` is empty or generic (e.g., "South Korea" / "대한민국"), gracefully
 * falls back to `fallbackKoreanName` or marks `disabled: true`.
 */
export function buildNearbyFoodLinks(
  koreanArea: string,
  fallbackKoreanName?: string
): NearbyFoodLinks {
  const appDomain = getAppDomain();
  const cleanedArea = (koreanArea ?? "").replace(/\([^)]*\)/g, "").trim();
  const cleanedFallback = (fallbackKoreanName ?? "").trim();

  let targetBase = "";
  let usedFallback = false;

  if (!isGenericArea(cleanedArea)) {
    targetBase = cleanedArea;
  } else if (cleanedFallback && !isGenericArea(cleanedFallback)) {
    targetBase = cleanedFallback;
    usedFallback = true;
  }

  if (!targetBase) {
    return {
      appUrl: "",
      webUrl: "",
      query: "",
      disabled: true,
      usedFallback: false,
    };
  }

  const query = `${targetBase} 맛집`;
  const encodedQuery = encodeURIComponent(query);

  return {
    appUrl: `nmap://search?query=${encodedQuery}&appname=${appDomain}`,
    webUrl: `https://m.map.naver.com/search2/search.naver?query=${encodedQuery}`,
    query,
    disabled: false,
    usedFallback,
  };
}

/**
 * Builds a Naver Map Mobile Web search URL for `{koreanArea} {spotKoreanName}`
 * (avoiding duplicate prefixing if `spotKoreanName` already starts with `koreanArea`).
 */
export function buildNearbySpotMapUrl(
  koreanArea: string,
  spotKoreanName: string
): string {
  const cleanArea = (koreanArea ?? "").replace(/\([^)]*\)/g, "").trim();
  const cleanSpot = spotKoreanName.trim();

  if (!cleanArea || isGenericArea(cleanArea) || cleanSpot.startsWith(cleanArea)) {
    return `https://m.map.naver.com/search2/search.naver?query=${encodeURIComponent(
      cleanSpot
    )}`;
  }

  const combined = `${cleanArea} ${cleanSpot}`;
  return `https://m.map.naver.com/search2/search.naver?query=${encodeURIComponent(
    combined
  )}`;
}
