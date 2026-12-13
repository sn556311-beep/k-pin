"use client";

import React, { useState } from "react";
import {
  ArrowUpRight,
  Check,
  Copy,
  PencilLine,
  Trash2,
} from "lucide-react";
import { buildNaverAppUrl, buildNaverWebUrl } from "@/lib/naver-links";
import { trackNaverMapClick } from "@/lib/analytics";
import type { SavedPin } from "@/lib/types";

interface SavedPinsListProps {
  pins: SavedPin[];
  isHydrated: boolean;
  onUpdateMemo: (id: string, memo: string) => void;
  onDeletePin: (id: string) => void;
  onNotify: (message: string) => void;
}

export function SavedPinsList({
  pins,
  isHydrated,
  onUpdateMemo,
  onDeletePin,
  onNotify,
}: SavedPinsListProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [justSavedMemoId, setJustSavedMemoId] = useState<string | null>(null);

  const handleCopy = async (pin: SavedPin) => {
    try {
      await navigator.clipboard.writeText(pin.koreanName);
      setCopiedId(pin.id);
      onNotify(`Copied ${pin.koreanName}`);
      setTimeout(() => {
        setCopiedId((current) => (current === pin.id ? null : current));
      }, 1800);
    } catch {
      onNotify("Select the Korean text to copy manually.");
    }
  };

  const handleMemoBlur = (id: string) => {
    setJustSavedMemoId(id);
    setTimeout(() => {
      setJustSavedMemoId((current) => (current === id ? null : current));
    }, 1400);
  };

  const count = isHydrated ? pins.length : 0;

  return (
    <section aria-label="Saved places" className="mt-8 pb-10">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-[13px] font-semibold tracking-[-0.01em] text-[#F3F4F6]">
            Saved Places
          </h2>
          <span className="inline-flex h-5 min-w-[22px] items-center justify-center rounded-full border border-white/[0.08] bg-[#18191C] px-1.5 text-[11px] font-semibold tabular-nums text-[#9CA3AF]">
            {count}
          </span>
        </div>

        <span className="text-[12px] text-[#9CA3AF]">
          Stored on this device
        </span>
      </div>

      {!isHydrated ? (
        <div className="mt-2.5 border-t border-white/[0.08] py-5 text-[13px] text-[#9CA3AF]">
          Loading saved places...
        </div>
      ) : pins.length === 0 ? (
        <div className="mt-2.5 border-t border-white/[0.08] py-5">
          <p className="text-[14px] font-medium text-[#F3F4F6]">
            No saved places yet
          </p>
          <p className="mt-0.5 text-[13px] text-[#9CA3AF]">
            Search a place, paste a link, or drop a screenshot above to save
            spots offline.
          </p>
        </div>
      ) : (
        <ul className="mt-2.5 divide-y divide-white/[0.08] overflow-hidden rounded-2xl border border-white/[0.08] bg-[#18191C]">
          {pins.map((pin) => {
            const appUrl = buildNaverAppUrl(pin);
            const webUrl = buildNaverWebUrl(pin);
            const isCopied = copiedId === pin.id;

            return (
              <li key={pin.id} className="px-4 py-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <h3 className="truncate text-[16px] font-bold tracking-[-0.015em] text-[#F3F4F6]">
                        {pin.koreanName}
                      </h3>
                      <button
                        type="button"
                        onClick={() => void handleCopy(pin)}
                        aria-label={`Copy Korean name for ${pin.englishName}`}
                        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#9CA3AF] transition hover:bg-white/[0.08] hover:text-[#F3F4F6]"
                      >
                        {isCopied ? (
                          <Check
                            className="h-3.5 w-3.5 text-[#03C75A]"
                            strokeWidth={1.75}
                          />
                        ) : (
                          <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                        )}
                      </button>
                    </div>

                    <p className="mt-0.5 truncate text-[12.5px] text-[#9CA3AF]">
                      {pin.englishName} · {pin.area}
                    </p>
                  </div>

                  {/* Compact [App] & [Web] Triggers + Delete */}
                  <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
                    <a
                      href={appUrl}
                      onClick={() => trackNaverMapClick("app", "saved_list")}
                      aria-label={`Open ${pin.englishName} in Naver Map App`}
                      className="inline-flex h-7 items-center rounded-md bg-[#03C75A] px-2.5 text-[12px] font-semibold text-white transition hover:bg-[#02B350] active:scale-[0.99]"
                    >
                      App
                    </a>

                    <a
                      href={webUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => trackNaverMapClick("web", "saved_list")}
                      aria-label={`Open ${pin.englishName} in browser`}
                      className="inline-flex h-7 items-center gap-0.5 rounded-md border border-white/[0.1] bg-[#1E1F23] px-2 text-[12px] font-medium text-[#F3F4F6] transition hover:border-white/[0.18] hover:bg-white/[0.06] active:scale-[0.99]"
                    >
                      <span>Web</span>
                      <ArrowUpRight
                        className="h-3 w-3 text-[#9CA3AF]"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    </a>

                    <button
                      type="button"
                      onClick={() => onDeletePin(pin.id)}
                      aria-label={`Delete ${pin.englishName} from saved places`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#9CA3AF] transition hover:bg-white/[0.08] hover:text-rose-400"
                    >
                      <Trash2
                        className="h-3.5 w-3.5"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                </div>

                {/* Inline Editable 1-Line Memo */}
                <div className="mt-2.5 flex h-8 items-center gap-2 rounded-lg border border-transparent bg-[#131417] px-2.5 transition-colors focus-within:border-white/[0.14] focus-within:bg-[#1E1F23]">
                  <PencilLine
                    className="h-3.5 w-3.5 shrink-0 text-[#6B7280]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    maxLength={100}
                    value={pin.memo}
                    onChange={(e) => onUpdateMemo(pin.id, e.target.value)}
                    onBlur={() => handleMemoBlur(pin.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.currentTarget.blur();
                      }
                    }}
                    aria-label={`Trip note for ${pin.englishName}`}
                    placeholder="Add a note, e.g. Go before 11am"
                    className="w-full bg-transparent text-[12.5px] text-[#F3F4F6] placeholder:text-[#6B7280] focus:outline-none"
                  />
                  {justSavedMemoId === pin.id && (
                    <span className="shrink-0 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#03C75A]">
                      Saved
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
