import { NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { extractCorePlaceQuery, resolveTextPlaceWithGemini } from "@/lib/gemini";
import { resolvePlaceWithKakaoLocal } from "@/lib/kakao-local";
import type { ApiErrorResponse, ResolvedPlace } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const rate = checkRateLimit(request);
  if (!rate.allowed) {
    return NextResponse.json<ApiErrorResponse>(
      {
        code: "RATE_LIMITED",
        message:
          "You've searched a lot of places quickly. Please wait a minute and try again.",
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(rate.retryAfterSeconds),
        },
      }
    );
  }

  let body: { query?: unknown };
  try {
    body = (await request.json()) as { query?: unknown };
  } catch {
    return NextResponse.json<ApiErrorResponse>(
      {
        code: "INVALID_JSON",
        message: "Invalid request payload.",
      },
      { status: 400 }
    );
  }

  const query = typeof body.query === "string" ? body.query.trim() : "";
  if (query.length < 2 || query.length > 240) {
    return NextResponse.json<ApiErrorResponse>(
      {
        code: "INVALID_QUERY",
        message:
          "Enter or speak a place name or neighborhood (2 to 240 characters), e.g. Onion Seongsu.",
      },
      { status: 400 }
    );
  }

  // 1) Kakao Local API lookup (Korean name + road address) when KAKAO_REST_API_KEY is set.
  //    English-only queries with 0 Kakao results fall back to OSM Nominatim inside
  //    resolvePlaceWithKakaoLocal. Returns null when the key is missing -> existing flow.
  try {
    const coreQuery = extractCorePlaceQuery(query) || query;
    const kakao = await resolvePlaceWithKakaoLocal({ query: coreQuery });

    if (kakao) {
      const payload: ResolvedPlace = {
        koreanName: kakao.koreanName,
        englishName: kakao.englishName,
        area: kakao.area,
        koreanArea: kakao.koreanArea,
        englishArea: kakao.englishArea,
        searchQuery: kakao.searchQuery,
        lat: kakao.lat,
        lng: kakao.lng,
        roadAddress: kakao.roadAddress,
        confidence: kakao.confidence,
        note: kakao.note,
        source: "manual_text",
        isPreviewMode: false,
      };

      return NextResponse.json<ResolvedPlace>(payload, { status: 200 });
    }
  } catch (error) {
    console.warn("[K-Pin /api/resolve-text] Kakao Local lookup failed:", error);
  }

  // 2) Fallback: Gemini typo-tolerant resolution, or Preview Mode fallback.
  try {
    const candidate = await resolveTextPlaceWithGemini(query);

    if (
      !candidate.foundPlace ||
      !candidate.koreanName?.trim() ||
      !candidate.searchQuery?.trim()
    ) {
      return NextResponse.json<ApiErrorResponse>(
        {
          code: "PLACE_NOT_FOUND",
          message:
            "Couldn't match that to a place in South Korea. Try adding the neighborhood, e.g. Onion Seongsu.",
        },
        { status: 422 }
      );
    }

    const payload: ResolvedPlace = {
      koreanName: candidate.koreanName.trim(),
      englishName:
        candidate.englishName?.trim() || candidate.koreanName.trim(),
      area: candidate.area?.trim() || "대한민국 (South Korea)",
      koreanArea: candidate.koreanArea?.trim() ?? "",
      englishArea: candidate.englishArea?.trim() || "South Korea",
      searchQuery:
        candidate.searchQuery.trim() || candidate.koreanName.trim(),
      lat: candidate.lat ?? null,
      lng: candidate.lng ?? null,
      confidence: candidate.confidence || "medium",
      note: candidate.note?.trim() || undefined,
      source: "manual_text",
      isPreviewMode: candidate.isPreviewMode ?? false,
    };

    return NextResponse.json<ResolvedPlace>(payload, { status: 200 });
  } catch (error) {
    console.error("[K-Pin /api/resolve-text] Gemini error:", error);
    return NextResponse.json<ApiErrorResponse>(
      {
        code: "AI_SERVICE_ERROR",
        message:
          "Couldn't search for that place right now. Please try again in a moment.",
      },
      { status: 502 }
    );
  }
}
