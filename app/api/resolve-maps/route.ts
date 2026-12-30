import { NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  resolveGoogleMapsLink,
  validateGoogleMapsInputUrl,
} from "@/lib/maps-parser";
import { resolvePlaceWithKakaoLocal } from "@/lib/kakao-local";
import { normalizeMapsPlaceWithGemini } from "@/lib/gemini";
import type { ApiErrorResponse, ResolvedPlace } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const rate = checkRateLimit(request);
  if (!rate.allowed) {
    return NextResponse.json<ApiErrorResponse>(
      {
        code: "RATE_LIMITED",
        message:
          "You've converted a lot of places quickly. Please wait a minute and try again.",
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(rate.retryAfterSeconds),
        },
      }
    );
  }

  let body: { url?: unknown };
  try {
    body = (await request.json()) as { url?: unknown };
  } catch {
    return NextResponse.json<ApiErrorResponse>(
      {
        code: "INVALID_JSON",
        message: "Invalid request payload.",
      },
      { status: 400 }
    );
  }

  const rawUrl = typeof body.url === "string" ? body.url.trim() : "";
  if (!rawUrl || rawUrl.length > 2048) {
    return NextResponse.json<ApiErrorResponse>(
      {
        code: "INVALID_URL",
        message: "Please paste a valid Google Maps link.",
      },
      { status: 400 }
    );
  }

  // Validate URL format & block private/local SSRF targets before fetching
  const validation = validateGoogleMapsInputUrl(rawUrl);
  if (!validation.ok) {
    return NextResponse.json<ApiErrorResponse>(
      {
        code: validation.code,
        message: validation.message,
      },
      { status: validation.status }
    );
  }

  // Follow redirects manually (per-hop SSRF + Google-only validation, 6s overall
  // timeout, max 6 hops) and parse place name / coordinates from the final URL
  const extracted = await resolveGoogleMapsLink(validation.url);
  if (!extracted) {
    return NextResponse.json<ApiErrorResponse>(
      {
        code: "REDIRECT_PARSE_FAILED",
        message: "Couldn't read that Google Maps link automatically.",
      },
      { status: 422 }
    );
  }

  // 1) Kakao Local API (Korean name + road address) when KAKAO_REST_API_KEY is set.
  //    Returns null when the key is missing or nothing matched -> existing flow below.
  try {
    const kakao = await resolvePlaceWithKakaoLocal({
      query: extracted.placeName,
      lat: extracted.lat,
      lng: extracted.lng,
    });

    if (kakao) {
      const payload: ResolvedPlace = {
        koreanName: kakao.koreanName,
        englishName: kakao.englishName,
        area: kakao.area,
        koreanArea: kakao.koreanArea,
        englishArea: kakao.englishArea,
        searchQuery: kakao.searchQuery,
        lat: kakao.lat ?? extracted.lat,
        lng: kakao.lng ?? extracted.lng,
        roadAddress: kakao.roadAddress,
        confidence: kakao.confidence,
        note: kakao.note,
        source: "google_maps",
        isPreviewMode: false,
      };

      return NextResponse.json<ResolvedPlace>(payload, { status: 200 });
    }
  } catch (error) {
    console.warn("[K-Pin /api/resolve-maps] Kakao Local lookup failed:", error);
  }

  // 2) Fallback: Gemini normalization, or Preview Mode when GEMINI_API_KEY is unset.
  try {
    const normalized = await normalizeMapsPlaceWithGemini({
      extractedName: extracted.placeName,
      lat: extracted.lat,
      lng: extracted.lng,
    });

    const payload: ResolvedPlace = {
      koreanName: normalized.koreanName,
      englishName: normalized.englishName,
      area: normalized.area,
      koreanArea: normalized.koreanArea,
      englishArea: normalized.englishArea,
      searchQuery: normalized.searchQuery,
      lat: extracted.lat,
      lng: extracted.lng,
      confidence: "high",
      note: normalized.note,
      source: "google_maps",
      isPreviewMode: normalized.isPreviewMode ?? false,
    };

    return NextResponse.json<ResolvedPlace>(payload, { status: 200 });
  } catch (error) {
    console.error("[K-Pin /api/resolve-maps] Gemini error:", error);
    return NextResponse.json<ApiErrorResponse>(
      {
        code: "AI_SERVICE_ERROR",
        message:
          "Couldn't convert that place name right now. Please try again in a moment.",
      },
      { status: 502 }
    );
  }
}
