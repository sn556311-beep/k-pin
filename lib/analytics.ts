"use client";

import { track } from "@vercel/analytics";
import type { ConvertSource } from "@/lib/types";

export const MILESTONE_3_STORAGE_KEY = "kpin_milestone_3_fired";

type AnalyticsProperties = Record<string, string | number | boolean | null>;

function emitEvent(name: string, properties?: AnalyticsProperties): void {
  if (process.env.NODE_ENV !== "production") {
    console.debug(`[K-Pin Analytics] ${name}`, properties ?? {});
  }

  try {
    track(name, properties);
  } catch (err) {
    if (process.env.NODE_ENV !== "production") {
      console.debug("[K-Pin Analytics] track() skipped:", err);
    }
  }
}

export function trackConvertSuccess(source: ConvertSource): void {
  emitEvent("convert_success", { source });
}

export function trackConvertError(
  source: "google_maps" | "screenshot",
  code: string
): void {
  emitEvent("convert_error", { source, code });
}

export function trackNaverMapClick(
  target: "app" | "web",
  location: "result_card" | "saved_list"
): void {
  emitEvent("naver_map_click", { target, location });
}

export function trackNearbyFoodClick(area: string): void {
  emitEvent("nearby_food_click", { area });
}

export function trackPinSaved(totalPins: number): void {
  emitEvent("pin_saved", { total_pins: totalPins });

  if (totalPins >= 3 && typeof window !== "undefined") {
    try {
      const alreadyFired = window.localStorage.getItem(MILESTONE_3_STORAGE_KEY);
      if (alreadyFired !== "true") {
        window.localStorage.setItem(MILESTONE_3_STORAGE_KEY, "true");
        emitEvent("pins_milestone_3_saved", { total_pins: totalPins });
      }
    } catch {
      // Ignore storage access errors in private browsing mode
    }
  }
}
