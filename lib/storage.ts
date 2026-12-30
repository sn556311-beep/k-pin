import type { ResolvedPlace, SavedPin } from "@/lib/types";

export const SAVED_PINS_STORAGE_KEY = "kpin_saved_places_v1";

function isValidSavedPin(item: unknown): item is SavedPin {
  if (!item || typeof item !== "object") return false;
  const record = item as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    typeof record.koreanName === "string" &&
    typeof record.englishName === "string" &&
    typeof record.area === "string" &&
    typeof record.searchQuery === "string" &&
    (typeof record.lat === "number" || record.lat === null) &&
    (typeof record.lng === "number" || record.lng === null) &&
    typeof record.memo === "string" &&
    typeof record.createdAt === "string"
  );
}

export function loadSavedPins(): SavedPin[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SAVED_PINS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidSavedPin);
  } catch {
    return [];
  }
}

export function persistSavedPins(pins: SavedPin[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SAVED_PINS_STORAGE_KEY, JSON.stringify(pins));
  } catch {
    // Ignore quota exceeded / restricted storage errors
  }
}

function normalizeKey(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

export function isPlaceAlreadySaved(
  pins: SavedPin[],
  place: Pick<ResolvedPlace, "koreanName" | "searchQuery">
): boolean {
  const targetKorean = normalizeKey(place.koreanName);
  const targetQuery = normalizeKey(place.searchQuery);
  return pins.some(
    (pin) =>
      normalizeKey(pin.koreanName) === targetKorean &&
      normalizeKey(pin.searchQuery) === targetQuery
  );
}

export function createSavedPin(place: ResolvedPlace): SavedPin {
  const id =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `kpin_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

  return {
    id,
    koreanName: place.koreanName,
    englishName: place.englishName,
    area: place.area,
    searchQuery: place.searchQuery,
    lat: typeof place.lat === "number" && Number.isFinite(place.lat) ? place.lat : null,
    lng: typeof place.lng === "number" && Number.isFinite(place.lng) ? place.lng : null,
    ...(place.roadAddress ? { roadAddress: place.roadAddress } : {}),
    memo: "",
    createdAt: new Date().toISOString(),
  };
}
