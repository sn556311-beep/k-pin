import { NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { exploreAreaWithGemini } from "@/lib/gemini";
import type { ApiErrorResponse, ExploreAreaResponse } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const rate = checkRateLimit(request);
  if (!rate.allowed) {
    return NextResponse.json<ApiErrorResponse>(
      {
        code: "RATE_LIMITED",
        message:
          "You've explored many neighborhoods quickly. Please wait a minute and try again.",
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(rate.retryAfterSeconds),
        },
      }
    );
  }

  let body: {
    koreanArea?: unknown;
    englishArea?: unknown;
    excludeKoreanName?: unknown;
    placeEnglishName?: unknown;
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json<ApiErrorResponse>(
      {
        code: "INVALID_JSON",
        message: "Invalid request payload.",
      },
      { status: 400 }
    );
  }

  const koreanArea =
    typeof body.koreanArea === "string" ? body.koreanArea.trim().slice(0, 80) : "";
  const englishArea =
    typeof body.englishArea === "string"
      ? body.englishArea.trim().slice(0, 80)
      : "Seoul";
  const excludeKoreanName =
    typeof body.excludeKoreanName === "string"
      ? body.excludeKoreanName.trim().slice(0, 120)
      : "";
  const placeEnglishName =
    typeof body.placeEnglishName === "string"
      ? body.placeEnglishName.trim().slice(0, 120)
      : "";

  try {
    const result = await exploreAreaWithGemini({
      koreanArea,
      englishArea,
      excludeKoreanName,
      placeEnglishName,
    });

    return NextResponse.json<ExploreAreaResponse>(result, { status: 200 });
  } catch (error) {
    console.error("[K-Pin /api/explore-area] Error:", error);
    return NextResponse.json<ApiErrorResponse>(
      {
        code: "AI_SERVICE_ERROR",
        message:
          "Couldn't load nearby recommendations right now. Try again or open Naver Map search.",
      },
      { status: 502 }
    );
  }
}
