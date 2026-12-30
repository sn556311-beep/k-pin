export type ConfidenceLevel = "high" | "medium" | "low";

export type ConvertSource = "google_maps" | "screenshot" | "manual_text";

export interface ResolvedPlace {
  koreanName: string;
  englishName: string;
  area: string;
  koreanArea: string;
  englishArea: string;
  searchQuery: string;
  lat: number | null;
  lng: number | null;
  /** Korean road-name address (도로명 주소), when matched via Kakao Local. */
  roadAddress?: string;
  confidence?: ConfidenceLevel;
  note?: string;
  source?: ConvertSource;
  isPreviewMode?: boolean;
}

export type RecommendationCategory = "Food" | "Cafe" | "Spot";

export interface NearbyRecommendation {
  koreanName: string;
  englishName: string;
  category: RecommendationCategory;
  vibeTag: string;
  koreanArea: string;
  englishArea: string;
  area: string;
  searchQuery: string;
}

export interface ExploreAreaResponse {
  koreanArea: string;
  englishArea: string;
  spots: NearbyRecommendation[];
  isPreviewMode: boolean;
}

export interface SavedPin {
  id: string;
  koreanName: string;
  englishName: string;
  area: string;
  searchQuery: string;
  lat: number | null;
  lng: number | null;
  roadAddress?: string;
  memo: string;
  createdAt: string;
}

export interface ApiErrorResponse {
  code: string;
  message: string;
}
