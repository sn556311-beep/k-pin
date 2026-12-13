import { NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { resolveTextPlaceWithGemini } from "@/lib/gemini";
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
