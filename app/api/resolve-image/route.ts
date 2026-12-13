import { NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { resolveImagePlaceWithGemini } from "@/lib/gemini";
import type { ApiErrorResponse, ResolvedPlace } from "@/lib/types";

export const runtime = "nodejs";

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
]);

// ~2.8MB base64 length limit (~2.1MB binary image)
const MAX_BASE64_LENGTH = 2_950_000;

export async function POST(request: Request) {
  const rate = checkRateLimit(request);
  if (!rate.allowed) {
    return NextResponse.json<ApiErrorResponse>(
      {
        code: "RATE_LIMITED",
        message:
          "You've scanned a lot of screenshots quickly. Please wait a minute and try again.",
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(rate.retryAfterSeconds),
        },
      }
    );
  }

  let body: { imageBase64?: unknown; mimeType?: unknown };
  try {
    body = (await request.json()) as {
      imageBase64?: unknown;
      mimeType?: unknown;
    };
  } catch {
    return NextResponse.json<ApiErrorResponse>(
      {
        code: "INVALID_JSON",
        message: "Invalid screenshot upload payload.",
      },
      { status: 400 }
    );
  }

  const rawImage =
    typeof body.imageBase64 === "string" ? body.imageBase64.trim() : "";
  const rawMime =
    typeof body.mimeType === "string"
      ? body.mimeType.trim().toLowerCase()
      : "image/jpeg";

  if (!rawImage) {
    return NextResponse.json<ApiErrorResponse>(
      {
        code: "MISSING_IMAGE",
        message: "Please choose a screenshot to scan.",
      },
      { status: 400 }
    );
  }

  // Strip optional data URL prefix if included
  const cleanedBase64 = rawImage.includes(",")
    ? rawImage.split(",")[1]?.trim() ?? ""
    : rawImage;

  if (!cleanedBase64 || cleanedBase64.length > MAX_BASE64_LENGTH) {
    return NextResponse.json<ApiErrorResponse>(
      {
        code: "IMAGE_TOO_LARGE",
        message:
          "Screenshot is too large. Crop closer to the shop name or location tag (under 2MB).",
      },
      { status: 413 }
    );
  }

  const normalizedMime =
    rawMime === "image/jpg" ? "image/jpeg" : rawMime;

  if (!ALLOWED_IMAGE_MIME_TYPES.has(normalizedMime)) {
    return NextResponse.json<ApiErrorResponse>(
      {
        code: "UNSUPPORTED_IMAGE_TYPE",
        message: "Please upload a JPEG, PNG, or WebP screenshot.",
      },
      { status: 400 }
    );
  }

  try {
    const candidate = await resolveImagePlaceWithGemini({
      base64Data: cleanedBase64,
      mimeType: normalizedMime,
    });

    if (
      !candidate.foundPlace ||
      !candidate.koreanName?.trim() ||
      !candidate.searchQuery?.trim()
    ) {
      return NextResponse.json<ApiErrorResponse>(
        {
          code: "NO_PLACE_FOUND",
          message:
            "Couldn't spot an identifiable Korean place in that screenshot. Try cropping closer to the Instagram location tag, Korean address, or shop sign.",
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
      source: "screenshot",
      isPreviewMode: candidate.isPreviewMode ?? false,
    };

    return NextResponse.json<ResolvedPlace>(payload, { status: 200 });
  } catch (error) {
    console.error("[K-Pin /api/resolve-image] Gemini Vision error:", error);
    return NextResponse.json<ApiErrorResponse>(
      {
        code: "AI_SERVICE_ERROR",
        message:
          "Couldn't analyze that screenshot right now. Please try again in a moment.",
      },
      { status: 502 }
    );
  }
}
