import type { ConfidenceLevel } from "@/lib/types";

/**
 * Kakao Local API client (server-side only).
 *
 * Uses `process.env.KAKAO_REST_API_KEY` — never hardcode or log the key.
 * When the env var is missing every exported lookup returns null/[] so the
 * routes can degrade to the existing Gemini/preview behaviour.
 *
 * Flow:
 *  1. Kakao Local keyword search (near coordinates when we have them).
 *  2. If 0 results (typical for English-only shop names), fall back to OSM
 *     Nominatim (countrycodes=kr, User-Agent: K-Pin/1.0) to get coordinates,
 *     then query Kakao Local around those coordinates.
 *  3. If keyword search still finds nothing, use Kakao coord2address for the
 *     road address (and try that address in keyword search for a real place).
 */

const KAKAO_KEYWORD_ENDPOINT =
  "https://dapi.kakao.com/v2/local/search/keyword.json";
const KAKAO_COORD2ADDRESS_ENDPOINT =
  "https://dapi.kakao.com/v2/local/geo/coord2address.json";
const NOMINATIM_SEARCH_ENDPOINT = "https://nominatim.openstreetmap.org/search";

const KAKAO_TIMEOUT_MS = 4500;
const NOMINATIM_TIMEOUT_MS = 4000;
export const NOMINATIM_USER_AGENT = "K-Pin/1.0";
const NOMINATIM_MIN_INTERVAL_MS = 1000;
const DEFAULT_KEYWORD_RADIUS_M = 1000;
const MAX_QUERY_LENGTH = 120;

// Rough bounding box for South Korea (incl. Jeju) to sanity-check geocoder hits.
const KOREA_BOUNDS = { minLat: 33.0, maxLat: 38.7, minLng: 124.5, maxLng: 132.0 };

const AREA_ENGLISH_HINTS: Array<{ pattern: RegExp; englishArea: string }> = [
  { pattern: /성수/, englishArea: "Seongsu-dong" },
  { pattern: /대치/, englishArea: "Daechi-dong" },
  { pattern: /역삼/, englishArea: "Yeoksam-dong" },
  { pattern: /삼성|코엑스/, englishArea: "Samseong-dong" },
  { pattern: /청담/, englishArea: "Cheongdam-dong" },
  { pattern: /신사/, englishArea: "Sinsa-dong" },
  { pattern: /강남/, englishArea: "Gangnam" },
  { pattern: /홍대|서교/, englishArea: "Hongdae" },
  { pattern: /명동/, englishArea: "Myeong-dong" },
  { pattern: /안국|북촌|계동|가회/, englishArea: "Anguk" },
  { pattern: /종로/, englishArea: "Jongno" },
  { pattern: /연남/, englishArea: "Yeonnam-dong" },
  { pattern: /이태원|한남/, englishArea: "Itaewon" },
  { pattern: /익선/, englishArea: "Ikseon-dong" },
  { pattern: /압구정/, englishArea: "Apgujeong" },
  { pattern: /인사동/, englishArea: "Insadong" },
  { pattern: /마포|공덕|합정/, englishArea: "Mapo" },
  { pattern: /서초|교대/, englishArea: "Seocho" },
  { pattern: /잠실|송파/, englishArea: "Jamsil" },
  { pattern: /대학로|혜화/, englishArea: "Daehangno" },
  { pattern: /해운대/, englishArea: "Haeundae" },
  { pattern: /광안리|수영/, englishArea: "Gwangalli" },
  { pattern: /서면/, englishArea: "Seomyeon" },
  { pattern: /제주/, englishArea: "Jeju" },
  { pattern: /경주/, englishArea: "Gyeongju" },
  { pattern: /전주/, englishArea: "Jeonju" },
];

export interface KakaoKeywordDocument {
  id?: string;
  place_name?: string;
  category_name?: string;
  category_group_code?: string;
  category_group_name?: string;
  phone?: string;
  address_name?: string;
  road_address_name?: string;
  x?: string;
  y?: string;
  place_url?: string;
  distance?: string;
}

export interface KakaoReverseAddress {
  roadAddress?: string;
  jibunAddress?: string;
  buildingName?: string;
  /** Best raw address string (road address preferred) for region parsing. */
  addressName: string;
}

export interface NominatimHit {
  lat: number;
  lng: number;
  displayName: string;
  name: string;
}

export interface KakaoLocalLookupParams {
  query?: string;
  lat?: number | null;
  lng?: number | null;
}

export type KakaoMatchVia =
  | "kakao_keyword"
  | "kakao_coord2address"
  | "osm_then_kakao";

export interface KakaoLocalResult {
  koreanName: string;
  englishName: string;
  roadAddress?: string;
  area: string;
  koreanArea: string;
  englishArea: string;
  searchQuery: string;
  lat: number | null;
  lng: number | null;
  confidence: ConfidenceLevel;
  note?: string;
  matchedVia: KakaoMatchVia;
}

interface FetchOptions {
  apiKey?: string | null;
  fetchImpl?: typeof fetch;
}

export function getKakaoRestApiKey(): string | null {
  const key = process.env.KAKAO_REST_API_KEY?.trim();
  return key ? key : null;
}

export function isKakaoLocalConfigured(): boolean {
  return getKakaoRestApiKey() !== null;
}

export function isValidLatLng(
  lat: number | null | undefined,
  lng: number | null | undefined
): lat is number {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function isInKoreaBounds(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= KOREA_BOUNDS.minLat &&
    lat <= KOREA_BOUNDS.maxLat &&
    lng >= KOREA_BOUNDS.minLng &&
    lng <= KOREA_BOUNDS.maxLng
  );
}

function parseCoord(value: string | undefined): number | null {
  if (!value) return null;
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function hasHangul(text: string): boolean {
  return /[\u3131-\u318e\uac00-\ud7a3]/.test(text);
}

function hasLatinLetter(text: string): boolean {
  return /[A-Za-z]/.test(text);
}

/** True when the query is mostly English/Latin letters with no Hangul. */
export function isLatinOnlyQuery(query: string): boolean {
  const trimmed = query.trim();
  if (!trimmed) return false;
  return hasLatinLetter(trimmed) && !hasHangul(trimmed);
}

/**
 * Derives a concise Korean neighborhood + English display area from a Korean
 * address string (jibun or road address) such as
 * "서울 성동구 성수동2가 277-1" or "서울 강남구 테헤란로 123".
 */
export function buildAreaFromKoreanAddress(addressName: string): {
  koreanArea: string;
  englishArea: string;
  area: string;
} {
  const cleaned = addressName.trim().replace(/\s+/g, " ");
  const tokens = cleaned ? cleaned.split(" ") : [];

  let koreanArea = "";
  for (let i = 2; i < tokens.length; i += 1) {
    if (/(?:동|가|읍|면|리)$/.test(tokens[i])) {
      koreanArea = tokens[i];
      break;
    }
  }
  if (!koreanArea && tokens.length >= 2) {
    koreanArea = tokens[1];
  }

  const hint =
    AREA_ENGLISH_HINTS.find((entry) =>
      entry.pattern.test(koreanArea)
    ) ??
    AREA_ENGLISH_HINTS.find((entry) => entry.pattern.test(cleaned));
  const englishArea = hint?.englishArea ?? "South Korea";
  const area = koreanArea
    ? englishArea !== "South Korea"
      ? `${koreanArea} (${englishArea})`
      : koreanArea
    : "대한민국 (South Korea)";

  return { koreanArea, englishArea, area };
}

async function fetchJsonWithTimeout<T>(
  url: string,
  headers: Record<string, string>,
  timeoutMs: number,
  fetchImpl: typeof fetch
): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      method: "GET",
      headers,
      signal: controller.signal,
      cache: "no-store",
    });
    if (!response.ok) {
      // Log only the status + path — never headers or the API key.
      let pathname = "unknown";
      try {
        pathname = new URL(url).pathname;
      } catch {
        // ignore
      }
      console.warn(
        `[K-Pin Kakao Local] HTTP ${response.status} from ${pathname}`
      );
      return null;
    }
    return (await response.json()) as T;
  } catch (error) {
    console.warn(
      "[K-Pin Kakao Local] request failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function searchKakaoKeyword(
  params: {
    query: string;
    lat?: number | null;
    lng?: number | null;
    radius?: number;
    size?: number;
    sort?: "accuracy" | "distance";
  },
  options: FetchOptions = {}
): Promise<KakaoKeywordDocument[]> {
  const apiKey = options.apiKey ?? getKakaoRestApiKey();
  if (!apiKey) return [];

  const query = params.query.trim().replace(/\s+/g, " ").slice(0, MAX_QUERY_LENGTH);
  if (!query) return [];

  const fetchImpl = options.fetchImpl ?? fetch;
  const search = new URLSearchParams({
    query,
    size: String(params.size ?? 5),
  });

  if (isValidLatLng(params.lat, params.lng)) {
    search.set("x", String(params.lng));
    search.set("y", String(params.lat));
    search.set("radius", String(params.radius ?? DEFAULT_KEYWORD_RADIUS_M));
    search.set("sort", params.sort ?? "distance");
  }

  const json = await fetchJsonWithTimeout<{
    documents?: KakaoKeywordDocument[];
  }>(
    `${KAKAO_KEYWORD_ENDPOINT}?${search.toString()}`,
    {
      Authorization: `KakaoAK ${apiKey}`,
      Accept: "application/json",
    },
    KAKAO_TIMEOUT_MS,
    fetchImpl
  );

  return Array.isArray(json?.documents) ? json.documents : [];
}

interface KakaoCoord2AddressResponse {
  documents?: Array<{
    road_address?: {
      address_name?: string;
      building_name?: string;
      region_2depth_name?: string;
      region_3depth_name?: string;
    } | null;
    address?: {
      address_name?: string;
      region_2depth_name?: string;
      region_3depth_name?: string;
    } | null;
  }>;
}

export async function reverseGeocodeWithKakao(
  lat: number,
  lng: number,
  options: FetchOptions = {}
): Promise<KakaoReverseAddress | null> {
  const apiKey = options.apiKey ?? getKakaoRestApiKey();
  if (!apiKey) return null;
  if (!isValidLatLng(lat, lng)) return null;

  const fetchImpl = options.fetchImpl ?? fetch;
  const search = new URLSearchParams({
    x: String(lng),
    y: String(lat),
    input_coord: "WGS84",
  });

  const json = await fetchJsonWithTimeout<KakaoCoord2AddressResponse>(
    `${KAKAO_COORD2ADDRESS_ENDPOINT}?${search.toString()}`,
    {
      Authorization: `KakaoAK ${apiKey}`,
      Accept: "application/json",
    },
    KAKAO_TIMEOUT_MS,
    fetchImpl
  );

  const doc = json?.documents?.[0];
  if (!doc) return null;

  const roadAddress = doc.road_address?.address_name?.trim() || undefined;
  const jibunAddress = doc.address?.address_name?.trim() || undefined;
  const buildingName = doc.road_address?.building_name?.trim() || undefined;
  // Jibun address carries the dong/ga token used for the neighborhood badge;
  // fall back to the road address when the jibun address is missing.
  const addressName = jibunAddress || roadAddress || "";

  if (!addressName) return null;

  return { roadAddress, jibunAddress, buildingName, addressName };
}

let lastNominatimRequestAt = 0;

/**
 * Geocodes a (usually English-only) place name inside South Korea via OSM
 * Nominatim. Sends the required `User-Agent: K-Pin/1.0` header and keeps at
 * least 1 second between requests (Nominatim usage policy).
 */
export async function geocodeWithNominatim(
  query: string,
  fetchImpl: typeof fetch = fetch
): Promise<NominatimHit | null> {
  const trimmed = query.trim().replace(/\s+/g, " ").slice(0, MAX_QUERY_LENGTH);
  if (!trimmed) return null;

  const waitMs = Math.max(
    0,
    NOMINATIM_MIN_INTERVAL_MS - (Date.now() - lastNominatimRequestAt)
  );
  if (waitMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
  lastNominatimRequestAt = Date.now();

  const search = new URLSearchParams({
    q: trimmed,
    format: "jsonv2",
    limit: "3",
    countrycodes: "kr",
    "accept-language": "en",
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), NOMINATIM_TIMEOUT_MS);
  try {
    const response = await fetchImpl(
      `${NOMINATIM_SEARCH_ENDPOINT}?${search.toString()}`,
      {
        method: "GET",
        headers: {
          "User-Agent": NOMINATIM_USER_AGENT,
          Accept: "application/json",
        },
        signal: controller.signal,
        cache: "no-store",
      }
    );
    if (!response.ok) return null;

    const json = (await response.json()) as Array<{
      lat?: string;
      lon?: string;
      display_name?: string;
      name?: string;
    }>;
    if (!Array.isArray(json)) return null;

    for (const item of json) {
      const lat = Number.parseFloat(item.lat ?? "");
      const lng = Number.parseFloat(item.lon ?? "");
      if (isInKoreaBounds(lat, lng)) {
        return {
          lat,
          lng,
          displayName: (item.display_name ?? "").trim(),
          name: (item.name ?? "").trim(),
        };
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function pickEnglishName(query: string, placeName: string): string {
  const cleanedQuery = query.trim().replace(/\s+/g, " ");
  if (cleanedQuery && isLatinOnlyQuery(cleanedQuery)) {
    return cleanedQuery;
  }
  return placeName;
}

export function buildResultFromKeywordDoc(
  doc: KakaoKeywordDocument,
  params: { query: string; matchedVia: KakaoMatchVia; note?: string }
): KakaoLocalResult | null {
  const placeName = doc.place_name?.trim();
  if (!placeName) return null;

  const lat = parseCoord(doc.y);
  const lng = parseCoord(doc.x);
  const roadAddress = doc.road_address_name?.trim() || undefined;
  const regionSource =
    doc.address_name?.trim() || doc.road_address_name?.trim() || "";
  const { koreanArea, englishArea, area } =
    buildAreaFromKoreanAddress(regionSource);

  return {
    koreanName: placeName,
    englishName: pickEnglishName(params.query, placeName),
    roadAddress,
    area,
    koreanArea,
    englishArea,
    searchQuery: placeName,
    lat,
    lng,
    confidence: "high",
    note: params.note,
    matchedVia: params.matchedVia,
  };
}

function buildResultFromReverseAddress(params: {
  reverse: KakaoReverseAddress;
  lat: number;
  lng: number;
  query: string;
  osmHit: NominatimHit | null;
}): KakaoLocalResult {
  const { reverse, lat, lng, query, osmHit } = params;
  const roadAddress = reverse.roadAddress || reverse.jibunAddress;
  const osmKoreanName =
    osmHit?.name && hasHangul(osmHit.name) ? osmHit.name : "";

  const koreanName =
    reverse.buildingName || osmKoreanName || roadAddress || query.trim();

  const { koreanArea, englishArea, area } = buildAreaFromKoreanAddress(
    reverse.addressName
  );

  const englishName =
    query.trim() && isLatinOnlyQuery(query)
      ? query.trim().replace(/\s+/g, " ")
      : osmHit?.name && !hasHangul(osmHit.name)
        ? osmHit.name
        : koreanName;

  const note = osmHit
    ? "Located via OpenStreetMap coordinates and matched to a Kakao road address. Confirm the shop name on Naver Map."
    : "Matched by coordinates to a Kakao road address. Confirm the shop name on Naver Map.";

  return {
    koreanName,
    englishName,
    roadAddress,
    area,
    koreanArea,
    englishArea,
    searchQuery: koreanName,
    lat,
    lng,
    confidence: "medium",
    note,
    matchedVia: "kakao_coord2address",
  };
}

function buildResultFromOsmHit(
  osmHit: NominatimHit,
  query: string
): KakaoLocalResult {
  const koreanName = osmHit.name || query.trim() || osmHit.displayName;
  const englishName =
    query.trim() && isLatinOnlyQuery(query)
      ? query.trim().replace(/\s+/g, " ")
      : koreanName;
  const { koreanArea, englishArea, area } = buildAreaFromKoreanAddress(
    osmHit.displayName
  );

  return {
    koreanName,
    englishName,
    area,
    koreanArea,
    englishArea,
    searchQuery: koreanName,
    lat: osmHit.lat,
    lng: osmHit.lng,
    confidence: "low",
    note: "Matched via OpenStreetMap coordinates only. Confirm the shop name in Naver Map before heading out.",
    matchedVia: "osm_then_kakao",
  };
}

/**
 * Resolves a place name and/or coordinates to a Korean business name + road
 * address using the Kakao Local API, with OSM Nominatim as a coordinate
 * fallback for English-only names. Returns null when Kakao is not configured
 * (missing KAKAO_REST_API_KEY) or nothing matched.
 */
export async function resolvePlaceWithKakaoLocal(
  params: KakaoLocalLookupParams,
  options: FetchOptions = {}
): Promise<KakaoLocalResult | null> {
  const apiKey = options.apiKey ?? getKakaoRestApiKey();
  if (!apiKey) return null;
  const fetchImpl = options.fetchImpl ?? fetch;

  const rawQuery = (params.query ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, MAX_QUERY_LENGTH);
  const hasCoords = isValidLatLng(params.lat, params.lng);
  const lat = hasCoords ? (params.lat as number) : null;
  const lng = hasCoords ? (params.lng as number) : null;

  // 1) Direct Kakao keyword search (radius-limited around coords first)
  if (rawQuery) {
    let docs = await searchKakaoKeyword(
      { query: rawQuery, lat, lng },
      { apiKey, fetchImpl }
    );
    if (docs.length === 0 && hasCoords) {
      // Retry without the radius restriction
      docs = await searchKakaoKeyword(
        { query: rawQuery },
        { apiKey, fetchImpl }
      );
    }
    if (docs.length > 0) {
      const built = buildResultFromKeywordDoc(docs[0], {
        query: rawQuery,
        matchedVia: "kakao_keyword",
      });
      if (built) {
        // Keep the input coordinates when Kakao did not return its own
        if (built.lat === null || built.lng === null) {
          built.lat = lat;
          built.lng = lng;
        }
        return built;
      }
    }
  }

  // 2) Coordinates we already trust (e.g. from a Google Maps link): coord2address
  if (hasCoords && lat !== null && lng !== null) {
    const reverse = await reverseGeocodeWithKakao(lat, lng, {
      apiKey,
      fetchImpl,
    });
    if (reverse) {
      return buildResultFromReverseAddress({
        reverse,
        lat,
        lng,
        query: rawQuery,
        osmHit: null,
      });
    }
  }

  // 3) OSM Nominatim fallback for English-only names with 0 Kakao results:
  //    geocode with OSM (countrycodes=kr) -> Kakao keyword near those coords
  //    -> Kakao coord2address at those coords.
  let osmHit: NominatimHit | null = null;
  if (rawQuery) {
    osmHit = await geocodeWithNominatim(rawQuery, fetchImpl);
    if (osmHit) {
      const nearDocs = await searchKakaoKeyword(
        {
          query: rawQuery,
          lat: osmHit.lat,
          lng: osmHit.lng,
        },
        { apiKey, fetchImpl }
      );
      if (nearDocs.length > 0) {
        const built = buildResultFromKeywordDoc(nearDocs[0], {
          query: rawQuery,
          matchedVia: "osm_then_kakao",
          note: "Matched via OpenStreetMap coordinates, then verified in Kakao Local.",
        });
        if (built) return built;
      }

      if (osmHit.name && osmHit.name !== rawQuery) {
        const nameDocs = await searchKakaoKeyword(
          {
            query: osmHit.name,
            lat: osmHit.lat,
            lng: osmHit.lng,
          },
          { apiKey, fetchImpl }
        );
        if (nameDocs.length > 0) {
          const built = buildResultFromKeywordDoc(nameDocs[0], {
            query: rawQuery,
            matchedVia: "osm_then_kakao",
            note: "Matched via OpenStreetMap coordinates, then verified in Kakao Local.",
          });
          if (built) return built;
        }
      }

      const reverse = await reverseGeocodeWithKakao(osmHit.lat, osmHit.lng, {
        apiKey,
        fetchImpl,
      });
      if (reverse) {
        return buildResultFromReverseAddress({
          reverse,
          lat: osmHit.lat,
          lng: osmHit.lng,
          query: rawQuery,
          osmHit,
        });
      }

      return buildResultFromOsmHit(osmHit, rawQuery);
    }
  }

  return null;
}
