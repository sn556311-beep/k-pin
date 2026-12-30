"use client";

import { Sparkles } from "lucide-react";
import { IMAGE_UPLOAD_ENABLED } from "@/lib/site";

export function Header() {
  return (
    <header className="pt-7 pb-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.08] bg-[#18191C] text-indigo-400">
            <Sparkles
              className="h-3.5 w-3.5"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </div>
          <h1 className="text-[26px] leading-none font-bold tracking-[-0.03em] text-[#F3F4F6]">
            K-Pin
          </h1>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#18191C] px-2.5 py-1 text-[11px] font-medium uppercase tracking-[0.05em] text-[#9CA3AF]">
          <span
            className="h-1.5 w-1.5 rounded-full bg-[#03C75A]"
            aria-hidden="true"
          />
          No account required
        </span>
      </div>

      <p className="mt-2.5 text-[14.5px] leading-[1.5] text-[#9CA3AF]">
        {IMAGE_UPLOAD_ENABLED
          ? "Search Korean places with English typos, paste a Google Maps link, or drop an IG screenshot to open in Naver Map."
          : "Search Korean places with English typos or paste a Google Maps link to open in Naver Map."}
      </p>
    </header>
  );
}
