import { NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  resolveGoogleMapsLink,
  validateGoogleMapsInputUrl,
} from "@/lib/maps-parser";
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

  // Follow redirects (6s AbortController timeout + mobile User-Agent) & parse place/coords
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
