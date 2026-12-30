"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Header } from "@/components/Header";
import { ConverterCard } from "@/components/ConverterCard";
import { ResultCard } from "@/components/ResultCard";
import { SavedPinsList } from "@/components/SavedPinsList";
import {
  createSavedPin,
  isPlaceAlreadySaved,
  loadSavedPins,
  persistSavedPins,
} from "@/lib/storage";
import { trackPinSaved } from "@/lib/analytics";
import type { ResolvedPlace, SavedPin } from "@/lib/types";

export default function HomePage() {
  const [resolvedPlace, setResolvedPlace] = useState<ResolvedPlace | null>(null);
  const [savedPins, setSavedPins] = useState<SavedPin[]>([]);
  const [isHydrated, setIsHydrated] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const resultContainerRef = useRef<HTMLDivElement>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setSavedPins(loadSavedPins());
    setIsHydrated(true);
  }, []);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const handlePlaceResolved = useCallback((place: ResolvedPlace) => {
    setResolvedPlace(place);
    setTimeout(() => {
      resultContainerRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }, 60);
  }, []);

  const handleSavePin = useCallback(
    (place: ResolvedPlace) => {
      setSavedPins((prev) => {
        if (isPlaceAlreadySaved(prev, place)) {
          return prev;
        }
        const newPin = createSavedPin(place);
        const updated = [newPin, ...prev];
        persistSavedPins(updated);
        trackPinSaved(updated.length);
        return updated;
      });
      showToast("Saved to your places");
    },
    [showToast]
  );

  const handleUpdateMemo = useCallback((id: string, memo: string) => {
    setSavedPins((prev) => {
      const updated = prev.map((pin) =>
        pin.id === id ? { ...pin, memo } : pin
      );
      persistSavedPins(updated);
      return updated;
    });
  }, []);

  const handleDeletePin = useCallback(
    (id: string) => {
      setSavedPins((prev) => {
        const updated = prev.filter((pin) => pin.id !== id);
        persistSavedPins(updated);
        return updated;
      });
      showToast("Place removed");
    },
    [showToast]
  );

  const isCurrentPlaceSaved =
    resolvedPlace !== null && isPlaceAlreadySaved(savedPins, resolvedPlace);

  return (
    <div className="relative min-h-dvh w-full">
      {/* Subtle Ambient Gemini Indigo + Naver Emerald Radial Hero Glow */}
      <div
        aria-hidden="true"
        className="hero-ambient-glow pointer-events-none absolute inset-x-0 top-0 mx-auto h-[380px] max-w-[680px]"
      />

      <div className="relative mx-auto flex min-h-dvh w-full max-w-[480px] flex-col px-4 pb-8">
        <Header />

        <main className="flex-1">
          <ConverterCard
            onPlaceResolved={handlePlaceResolved}
            onNotify={showToast}
          />

          {resolvedPlace && (
            <div ref={resultContainerRef}>
              <ResultCard
                place={resolvedPlace}
                isSaved={isCurrentPlaceSaved}
                savedPins={savedPins}
                onSavePin={handleSavePin}
                onNotify={showToast}
              />
            </div>
          )}

          <SavedPinsList
            pins={savedPins}
            isHydrated={isHydrated}
            onUpdateMemo={handleUpdateMemo}
            onDeletePin={handleDeletePin}
            onNotify={showToast}
          />
        </main>

        <footer className="mt-auto border-t border-white/[0.08] pt-4 text-center text-[11px] tracking-wide text-[#6B7280]">
          <p>K-Pin · Independent travel utility · Not affiliated with NAVER Corp.</p>
          <nav
            aria-label="Legal"
            className="mt-1.5 flex items-center justify-center gap-2.5"
          >
            <Link
              href="/privacy"
              className="transition hover:text-[#F3F4F6]"
            >
              Privacy Policy
            </Link>
            <span aria-hidden="true" className="text-white/15">
              ·
            </span>
            <Link href="/terms" className="transition hover:text-[#F3F4F6]">
              Terms of Service
            </Link>
          </nav>
        </footer>

        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none fixed inset-x-0 bottom-5 z-50 mx-auto flex max-w-[440px] justify-center px-4"
          >
            <div className="rounded-xl border border-white/[0.12] bg-[#1E1F23]/95 px-3.5 py-2 text-[12.5px] font-medium text-[#F3F4F6] shadow-lg backdrop-blur-md">
              {toastMessage}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
