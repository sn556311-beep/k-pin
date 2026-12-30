"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowUp,
  ClipboardPaste,
  Compass,
  Image as ImageIcon,
  Link2,
  Loader2,
  Mic,
  MicOff,
  Plus,
  RefreshCw,
  Sparkles,
  X,
} from "lucide-react";
import { compressScreenshot } from "@/lib/image-compress";
import { trackConvertError, trackConvertSuccess } from "@/lib/analytics";
import { IMAGE_UPLOAD_ENABLED } from "@/lib/site";
import type { ApiErrorResponse, ResolvedPlace } from "@/lib/types";

interface ConverterCardProps {
  onPlaceResolved: (place: ResolvedPlace) => void;
  onNotify: (message: string) => void;
}

interface BrowserSpeechRecognitionAlternative {
  readonly transcript: string;
  readonly confidence: number;
}

interface BrowserSpeechRecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: BrowserSpeechRecognitionAlternative;
}

interface BrowserSpeechRecognitionResultList {
  readonly length: number;
  [index: number]: BrowserSpeechRecognitionResult;
}

interface BrowserSpeechRecognitionEvent extends Event {
  readonly resultIndex: number;
  readonly results: BrowserSpeechRecognitionResultList;
}

interface BrowserSpeechRecognitionErrorEvent extends Event {
  readonly error: string;
  readonly message?: string;
}

interface BrowserSpeechRecognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: BrowserSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

const QUICK_TRY_QUERIES = [
  "Onion Seongsu",
  "Meikatsu Gangnam",
  "London Bagel Anguk",
] as const;

const VOICE_FALLBACK_HINT = IMAGE_UPLOAD_ENABLED
  ? "Please type or upload a screenshot instead."
  : "Please type the place name instead.";

export function isLikelyUrlInput(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;

  if (/https?:\/\/\S+/i.test(trimmed)) {
    return true;
  }

  if (
    /(?:^|\s)(?:maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/maps|(?:www\.|maps\.|m\.)?google\.[a-z.]{2,6}\/maps)\S*/i.test(
      trimmed
    )
  ) {
    return true;
  }

  // Single-token domain/path with no spaces (allows server URL/SSRF validator to inspect)
  if (
    !/\s/.test(trimmed) &&
    /^[a-z0-9-]+(?:\.[a-z0-9-]+)+\/\S*$/i.test(trimmed)
  ) {
    return true;
  }

  return false;
}

function buildClientQueryFallback(query: string): ResolvedPlace {
  const cleaned = query.trim().replace(/\s+/g, " ");
  return {
    koreanName: cleaned,
    englishName: cleaned,
    area: "대한민국 (South Korea)",
    koreanArea: "",
    englishArea: "South Korea",
    searchQuery: cleaned,
    lat: null,
    lng: null,
    confidence: "medium",
    note: "Preview Mode: Direct Naver Map search ready for your query.",
    source: "manual_text",
    isPreviewMode: true,
  };
}

export function ConverterCard({
  onPlaceResolved,
  onNotify,
}: ConverterCardProps) {
  const [queryInput, setQueryInput] = useState("");
  const [isResolving, setIsResolving] = useState(false);
  const [resolvingMode, setResolvingMode] = useState<
    "text" | "maps" | "screenshot" | null
  >(null);

  const [errorState, setErrorState] = useState<{
    code: string;
    message: string;
  } | null>(null);

  // Screenshot preview & retry state
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMeta, setPreviewMeta] = useState<string | null>(null);
  const [lastImagePayload, setLastImagePayload] = useState<{
    base64: string;
    mimeType: string;
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Browser-native Web Speech API Voice Search state
  const [isSpeechSupported, setIsSpeechSupported] = useState(false);
  const [isListening, setIsListening] = useState(false);

  const textInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const latestTranscriptRef = useRef("");
  const submittedFromVoiceRef = useRef(false);
  const hadVoiceErrorRef = useRef(false);
  const manualCancelWithoutSpeechRef = useRef(false);

  useEffect(() => {
    setIsSpeechSupported(Boolean(getSpeechRecognitionConstructor()));
    return () => {
      recognitionRef.current?.abort();
      recognitionRef.current = null;
    };
  }, []);

  const clearScreenshotState = useCallback(() => {
    setPreviewUrl(null);
    setPreviewMeta(null);
    setLastImagePayload(null);
  }, []);

  const sendCompressedImage = useCallback(
    async (payload: { base64: string; mimeType: string }) => {
      setIsResolving(true);
      setResolvingMode("screenshot");
      setErrorState(null);

      try {
        const response = await fetch("/api/resolve-image", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            imageBase64: payload.base64,
            mimeType: payload.mimeType,
          }),
        });

        const data = (await response.json()) as
          | ResolvedPlace
          | ApiErrorResponse;

        if (!response.ok) {
          const err = data as ApiErrorResponse;
          const code = err.code || `HTTP_${response.status}`;
          setErrorState({
            code,
            message:
              err.message ||
              "No Korean place detected. Crop closer to the location tag or shop sign.",
          });
          trackConvertError("screenshot", code);
          return;
        }

        const resolved = data as ResolvedPlace;
        trackConvertSuccess("screenshot");
        onPlaceResolved(resolved);
      } catch {
        const code = "NETWORK_ERROR";
        setErrorState({
          code,
          message: "Upload interrupted. Check your connection and retry.",
        });
        trackConvertError("screenshot", code);
      } finally {
        setIsResolving(false);
        setResolvingMode(null);
      }
    },
    [onPlaceResolved]
  );

  const processScreenshotFile = useCallback(
    async (file: File) => {
      setErrorState(null);
      setIsResolving(true);
      setResolvingMode("screenshot");

      try {
        const compressed = await compressScreenshot(file);
        setPreviewUrl(compressed.dataUrl);
        const kb = Math.max(1, Math.round(compressed.sizeBytes / 1024));
        setPreviewMeta(`${compressed.width}x${compressed.height} · ${kb} KB`);
        const payload = {
          base64: compressed.base64,
          mimeType: compressed.mimeType,
        };
        setLastImagePayload(payload);
        await sendCompressedImage(payload);
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : "Couldn't process that image. Please try another screenshot.";
        setErrorState({ code: "CLIENT_COMPRESS_ERROR", message });
        trackConvertError("screenshot", "CLIENT_COMPRESS_ERROR");
        setIsResolving(false);
        setResolvingMode(null);
      }
    },
    [sendCompressedImage]
  );

  // Global Ctrl+V / Cmd+V clipboard image paste support (only when image upload is enabled)
  useEffect(() => {
    if (!IMAGE_UPLOAD_ENABLED) return;

    const handleWindowPaste = (event: ClipboardEvent) => {
      if (isResolving) return;
      const items = event.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item.kind === "file" && item.type.startsWith("image/")) {
          const imageFile = item.getAsFile();
          if (imageFile) {
            event.preventDefault();
            onNotify("Scanning pasted screenshot...");
            void processScreenshotFile(imageFile);
            return;
          }
        }
      }
    };

    window.addEventListener("paste", handleWindowPaste);
    return () => {
      window.removeEventListener("paste", handleWindowPaste);
    };
  }, [isResolving, onNotify, processScreenshotFile]);

  const handleSearch = useCallback(
    async (rawValue: string) => {
      const trimmed = rawValue.trim();
      if (!trimmed) {
        setErrorState({
          code: "EMPTY_INPUT",
          message: "Type or speak a Korean place name, or paste a Google Maps link.",
        });
        textInputRef.current?.focus();
        return;
      }

      clearScreenshotState();
      setErrorState(null);
      const treatAsUrl = isLikelyUrlInput(trimmed);

      if (treatAsUrl) {
        setIsResolving(true);
        setResolvingMode("maps");
        try {
          const response = await fetch("/api/resolve-maps", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: trimmed }),
          });

          const data = (await response.json()) as
            | ResolvedPlace
            | ApiErrorResponse;

          if (!response.ok) {
            const err = data as ApiErrorResponse;
            const code = err.code || `HTTP_${response.status}`;
            setErrorState({
              code,
              message:
                err.message ||
                "Couldn't read that Google Maps link automatically.",
            });
            trackConvertError("google_maps", code);
            return;
          }

          const resolved = data as ResolvedPlace;
          trackConvertSuccess("google_maps");
          onPlaceResolved(resolved);
        } catch {
          const code = "NETWORK_ERROR";
          setErrorState({
            code,
            message: "Connection interrupted. Check your signal and try again.",
          });
          trackConvertError("google_maps", code);
        } finally {
          setIsResolving(false);
          setResolvingMode(null);
        }
        return;
      }

      // Typo-tolerant & spoken-sentence text search (/api/resolve-text)
      if (trimmed.length < 2) {
        setErrorState({
          code: "INVALID_QUERY",
          message: "Enter at least 2 characters, e.g. Onion Seongsu.",
        });
        return;
      }

      setIsResolving(true);
      setResolvingMode("text");
      try {
        const response = await fetch("/api/resolve-text", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: trimmed }),
        });

        const data = (await response.json()) as
          | ResolvedPlace
          | ApiErrorResponse;

        if (!response.ok) {
          if (response.status >= 500) {
            const fallback = buildClientQueryFallback(trimmed);
            trackConvertSuccess("manual_text");
            onPlaceResolved(fallback);
            return;
          }
          const err = data as ApiErrorResponse;
          setErrorState({
            code: err.code || `HTTP_${response.status}`,
            message:
              err.message ||
              "Couldn't find that place. Try adding a neighborhood like Seongsu or Hongdae.",
          });
          return;
        }

        const resolved = data as ResolvedPlace;
        trackConvertSuccess("manual_text");
        onPlaceResolved(resolved);
      } catch {
        const fallback = buildClientQueryFallback(trimmed);
        trackConvertSuccess("manual_text");
        onPlaceResolved(fallback);
      } finally {
        setIsResolving(false);
        setResolvingMode(null);
      }
    },
    [clearScreenshotState, onPlaceResolved]
  );

  const handleToggleVoiceSearch = () => {
    if (isResolving) return;

    if (isListening && recognitionRef.current) {
      if (!latestTranscriptRef.current.trim()) {
        manualCancelWithoutSpeechRef.current = true;
      }
      recognitionRef.current.stop();
      return;
    }

    const SpeechCtor = getSpeechRecognitionConstructor();
    if (!SpeechCtor) {
      setErrorState({
        code: "SPEECH_UNSUPPORTED",
        message:
          "Voice search isn't supported in this browser. " +
          VOICE_FALLBACK_HINT,
      });
      return;
    }

    recognitionRef.current?.abort();
    latestTranscriptRef.current = "";
    submittedFromVoiceRef.current = false;
    hadVoiceErrorRef.current = false;
    manualCancelWithoutSpeechRef.current = false;
    setErrorState(null);
    setQueryInput("");

    const recognition = new SpeechCtor();
    recognition.lang = "en-US";
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      setIsListening(true);
    };

    recognition.onresult = (event: BrowserSpeechRecognitionEvent) => {
      let transcript = "";
      let hasFinal = false;

      for (let i = 0; i < event.results.length; i += 1) {
        const result = event.results[i];
        const piece = result?.[0]?.transcript ?? "";
        transcript += piece;
        if (result?.isFinal) {
          hasFinal = true;
        }
      }

      const cleaned = transcript.trim();
      if (cleaned) {
        latestTranscriptRef.current = cleaned;
        setQueryInput(cleaned);
        setErrorState(null);
      }

      if (hasFinal && cleaned && !submittedFromVoiceRef.current) {
        submittedFromVoiceRef.current = true;
        setIsListening(false);
        recognition.stop();
        void handleSearch(cleaned);
      }
    };

    recognition.onerror = (event: BrowserSpeechRecognitionErrorEvent) => {
      hadVoiceErrorRef.current = true;
      setIsListening(false);

      if (event.error === "aborted" && manualCancelWithoutSpeechRef.current) {
        return;
      }

      if (
        event.error === "not-allowed" ||
        event.error === "service-not-allowed"
      ) {
        setErrorState({
          code: "MIC_PERMISSION_DENIED",
          message: "Microphone access denied. " + VOICE_FALLBACK_HINT,
        });
        return;
      }

      if (event.error === "no-speech") {
        setErrorState({
          code: "NO_SPEECH_DETECTED",
          message:
            "No speech detected. Tap the mic and say a place name, or type instead.",
        });
        return;
      }

      if (event.error === "audio-capture") {
        setErrorState({
          code: "NO_MICROPHONE",
          message:
            "No microphone found on this device. " + VOICE_FALLBACK_HINT,
        });
        return;
      }

      setErrorState({
        code: "VOICE_SEARCH_FAILED",
        message: "Voice recognition interrupted. " + VOICE_FALLBACK_HINT,
      });
    };

    recognition.onend = () => {
      setIsListening(false);

      if (!submittedFromVoiceRef.current && !hadVoiceErrorRef.current) {
        const pending = latestTranscriptRef.current.trim();
        if (pending.length >= 2) {
          submittedFromVoiceRef.current = true;
          void handleSearch(pending);
        } else if (!manualCancelWithoutSpeechRef.current) {
          setErrorState({
            code: "NO_SPEECH_DETECTED",
            message:
              "No speech detected. Tap the mic and say a place name, or type instead.",
          });
        }
      }
    };

    recognitionRef.current = recognition;

    try {
      recognition.start();
    } catch {
      setIsListening(false);
      setErrorState({
        code: "MIC_START_FAILED",
        message: "Microphone access denied. " + VOICE_FALLBACK_HINT,
      });
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isListening && recognitionRef.current) {
      manualCancelWithoutSpeechRef.current = true;
      recognitionRef.current.stop();
    }
    void handleSearch(queryInput);
  };

  const handleQuickTry = (sample: string) => {
    if (isListening && recognitionRef.current) {
      manualCancelWithoutSpeechRef.current = true;
      recognitionRef.current.stop();
    }
    setQueryInput(sample);
    void handleSearch(sample);
  };

  const handlePasteButton = async () => {
    try {
      if (IMAGE_UPLOAD_ENABLED && navigator.clipboard?.read) {
        try {
          const clipboardItems = await navigator.clipboard.read();
          for (const item of clipboardItems) {
            const imageType = item.types.find((t) => t.startsWith("image/"));
            if (imageType) {
              const blob = await item.getType(imageType);
              const file = new File([blob], "clipboard-screenshot.png", {
                type: imageType,
              });
              onNotify("Scanning pasted screenshot...");
              void processScreenshotFile(file);
              return;
            }
          }
        } catch {
          // Fall back to readText() when clipboard.read() is unsupported or text-only
        }
      }

      if (!navigator.clipboard?.readText) {
        onNotify("Press Ctrl+V / Cmd+V or long-press the bar to paste.");
        return;
      }

      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        onNotify("Your clipboard is empty.");
        return;
      }
      setQueryInput(text.trim());
      setErrorState(null);
      textInputRef.current?.focus();
    } catch {
      onNotify("Press Ctrl+V / Cmd+V or long-press the bar to paste.");
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processScreenshotFile(file);
    }
    e.target.value = "";
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (!IMAGE_UPLOAD_ENABLED) return;
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith("image/")) {
      void processScreenshotFile(file);
    }
  };

  const detectedUrlMode = isLikelyUrlInput(queryInput);
  const showRedirectRecovery = errorState?.code === "REDIRECT_PARSE_FAILED";

  return (
    <section aria-label="Search or convert Korean place">
      {IMAGE_UPLOAD_ENABLED && (
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="sr-only"
          aria-label="Upload Instagram or Map screenshot"
        />
      )}

      {/* Gemini-Inspired Unified AI Prompt Bar */}
      <div
        {...(IMAGE_UPLOAD_ENABLED
          ? {
              onDragOver: (e: React.DragEvent<HTMLDivElement>) => {
                e.preventDefault();
                setIsDragging(true);
              },
              onDragLeave: () => setIsDragging(false),
              onDrop: handleDrop,
            }
          : {})}
        className={`rounded-[22px] border bg-[#1E1F23] p-3 transition-all duration-200 focus-within:border-indigo-400/35 focus-within:shadow-prompt ${
          isDragging
            ? "border-[#03C75A]/60 bg-[#22242A] shadow-prompt"
            : isListening
              ? "border-[#03C75A]/45 shadow-prompt"
              : "border-white/[0.08]"
        }`}
      >
        <form onSubmit={handleFormSubmit}>
          {/* Screenshot Preview Attachment Strip */}
          {IMAGE_UPLOAD_ENABLED && previewUrl && (
            <div className="mb-2.5 flex items-center justify-between gap-2.5 rounded-xl border border-white/[0.08] bg-[#18191C] px-2.5 py-2">
              <div className="flex min-w-0 items-center gap-2.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt="Uploaded screenshot preview"
                  className="h-10 w-10 shrink-0 rounded-lg border border-white/[0.08] object-cover"
                />
                <div className="min-w-0">
                  <p className="truncate text-[12.5px] font-medium text-[#F3F4F6]">
                    {resolvingMode === "screenshot"
                      ? "Reading Korean signs & location tags..."
                      : "Screenshot scanned"}
                  </p>
                  {previewMeta && (
                    <p className="text-[11px] tabular-nums text-[#9CA3AF]">
                      {previewMeta}
                    </p>
                  )}
                </div>
              </div>

              {!isResolving && (
                <div className="flex shrink-0 items-center gap-1">
                  {lastImagePayload && errorState && (
                    <button
                      type="button"
                      onClick={() => void sendCompressedImage(lastImagePayload)}
                      className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/[0.08] bg-[#1E1F23] px-2 text-[11px] font-medium text-[#F3F4F6] hover:bg-white/[0.06]"
                    >
                      <RefreshCw className="h-3 w-3" strokeWidth={1.75} />
                      <span>Retry</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={clearScreenshotState}
                    aria-label="Clear screenshot preview"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[#9CA3AF] hover:bg-white/[0.06] hover:text-[#F3F4F6]"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Primary Text / Link / Live Voice Transcript Input Row */}
          <div className="flex items-center gap-2 px-1 py-1">
            <label htmlFor="unified-place-input" className="sr-only">
              Search a Korean place name or paste a Google Maps link
            </label>
            <input
              ref={textInputRef}
              id="unified-place-input"
              type="text"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={queryInput}
              onChange={(e) => {
                setQueryInput(e.target.value);
                if (errorState) setErrorState(null);
              }}
              placeholder={
                isListening
                  ? "Listening... say e.g. 'Take me to Onion in Seongsu'"
                  : "Type a place name (even with typos, e.g. 'onien seongsu') or paste a link..."
              }
              className="w-full bg-transparent text-[14.5px] leading-snug text-[#F3F4F6] placeholder:text-[#6B7280] focus:outline-none"
            />
            {queryInput && !isResolving && !isListening && (
              <button
                type="button"
                onClick={() => {
                  setQueryInput("");
                  setErrorState(null);
                  textInputRef.current?.focus();
                }}
                aria-label="Clear input"
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[#9CA3AF] transition hover:bg-white/[0.08] hover:text-[#F3F4F6]"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            )}
          </div>

          {/* Prompt Bar Bottom Action Toolbar */}
          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {IMAGE_UPLOAD_ENABLED && (
                <button
                  type="button"
                  disabled={isResolving}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#18191C] px-3 text-[12px] font-medium text-[#F3F4F6] transition hover:border-white/[0.16] hover:bg-white/[0.06] active:scale-[0.99] disabled:opacity-50"
                >
                  <Plus
                    className="h-3.5 w-3.5 text-indigo-400"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  <span>Upload Screenshot</span>
                </button>
              )}

              <button
                type="button"
                disabled={isResolving}
                onClick={handlePasteButton}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#18191C] px-2.5 text-[12px] font-medium text-[#9CA3AF] transition hover:border-white/[0.16] hover:text-[#F3F4F6] active:scale-[0.99] disabled:opacity-50"
              >
                <ClipboardPaste
                  className="h-3.5 w-3.5"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>Paste</span>
              </button>

              {queryInput.trim().length > 0 && !isListening && (
                <span className="hidden items-center gap-1 pl-1 text-[11px] font-medium text-[#9CA3AF] sm:inline-flex">
                  {detectedUrlMode ? (
                    <>
                      <Link2
                        className="h-3 w-3 text-[#03C75A]"
                        strokeWidth={1.75}
                      />
                      <span>Maps link</span>
                    </>
                  ) : (
                    <>
                      <Sparkles
                        className="h-3 w-3 text-indigo-400"
                        strokeWidth={1.75}
                      />
                      <span>Typo-tolerant</span>
                    </>
                  )}
                </span>
              )}
            </div>

            {/* Right-Side Action Cluster: Voice Mic Button + Primary Search Button */}
            <div className="flex shrink-0 items-center gap-1.5">
              {isSpeechSupported && (
                <button
                  type="button"
                  disabled={isResolving}
                  onClick={handleToggleVoiceSearch}
                  aria-pressed={isListening}
                  aria-label={
                    isListening ? "Stop voice search" : "Search by voice"
                  }
                  className={`relative inline-flex h-8 items-center justify-center rounded-full border transition active:scale-[0.97] disabled:opacity-50 ${
                    isListening
                      ? "gap-1.5 border-[#03C75A]/50 bg-gradient-to-r from-indigo-500/20 to-[#03C75A]/20 px-3 text-[#F3F4F6]"
                      : "w-8 border-white/[0.1] bg-[#18191C] text-[#9CA3AF] hover:border-indigo-400/40 hover:text-[#F3F4F6]"
                  }`}
                >
                  {isListening && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -inset-0.5 animate-pulse rounded-full ring-2 ring-[#03C75A]/45"
                    />
                  )}
                  {isListening ? (
                    <>
                      <MicOff
                        className="h-3.5 w-3.5 text-[#03C75A]"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span className="text-[12px] font-medium">
                        Listening...
                      </span>
                    </>
                  ) : (
                    <Mic
                      className="h-3.5 w-3.5"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  )}
                </button>
              )}

              <button
                type="submit"
                disabled={isResolving}
                aria-label="Resolve place for Naver Map"
                className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#F3F4F6] px-3.5 text-[12.5px] font-semibold text-[#0E0E10] transition hover:bg-white active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isResolving ? (
                  <>
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin"
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    <span>
                      {resolvingMode === "screenshot"
                        ? "Scanning"
                        : resolvingMode === "maps"
                          ? "Expanding"
                          : "Finding"}
                    </span>
                  </>
                ) : (
                  <>
                    <span>{detectedUrlMode ? "Convert" : "Search"}</span>
                    <ArrowUp
                      className="h-3.5 w-3.5"
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Explore Nearby · Food, Cafes & Spots (Quick-Try Chips) */}
      <div className="mt-3 rounded-2xl border border-violet-200/80 bg-gradient-to-b from-violet-50/95 to-white/95 p-3.5 shadow-sm">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-violet-100 text-violet-700">
            <Compass className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
          </span>
          <h2 className="text-[13px] font-bold tracking-[-0.01em] text-violet-950">
            Explore Nearby · Food, Cafes &amp; Spots
          </h2>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {QUICK_TRY_QUERIES.map((sample) => (
            <button
              key={sample}
              type="button"
              disabled={isResolving}
              onClick={() => handleQuickTry(sample)}
              className="inline-flex h-7 items-center rounded-full border border-violet-200 bg-violet-50/80 px-3 text-[12px] font-medium text-violet-900 shadow-sm transition hover:border-violet-300 hover:bg-violet-100 active:scale-[0.99] disabled:opacity-50"
            >
              {sample}
            </button>
          ))}
        </div>
      </div>

      {/* 422 Short-Link Recovery Notice */}
      {showRedirectRecovery && (
        <div
          role="alert"
          className="mt-3 rounded-2xl border border-white/[0.08] bg-[#18191C] p-3.5"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-indigo-400"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <div>
              <p className="text-[13.5px] font-semibold text-[#F3F4F6]">
                {errorState.message}
              </p>
              <p className="mt-0.5 text-[12.5px] leading-relaxed text-[#9CA3AF]">
                {IMAGE_UPLOAD_ENABLED
                  ? "Shortened Google links sometimes block previews. Type or speak the place name directly above, or upload a screenshot."
                  : "Shortened Google links sometimes block previews. Type or speak the place name directly above."}
              </p>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setQueryInput("");
                setErrorState(null);
                textInputRef.current?.focus();
              }}
              className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#1E1F23] px-3 text-[12.5px] font-medium text-[#F3F4F6] transition hover:bg-white/[0.08] active:scale-[0.99]"
            >
              <Sparkles
                className="h-3.5 w-3.5 text-indigo-400"
                strokeWidth={1.75}
              />
              <span>Type place name</span>
            </button>

            {IMAGE_UPLOAD_ENABLED && (
              <button
                type="button"
                onClick={() => {
                  setErrorState(null);
                  fileInputRef.current?.click();
                }}
                className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#1E1F23] px-3 text-[12.5px] font-medium text-[#F3F4F6] transition hover:bg-white/[0.08] active:scale-[0.99]"
              >
                <ImageIcon
                  className="h-3.5 w-3.5 text-[#9CA3AF]"
                  strokeWidth={1.75}
                />
                <span>Upload Screenshot</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Standard Validation / Microphone / Network / OCR Error */}
      {errorState && !showRedirectRecovery && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2.5 rounded-2xl border border-white/[0.08] bg-[#18191C] p-3 text-[13px] text-[#F3F4F6]"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-rose-400"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <p className="leading-snug text-[#9CA3AF]">{errorState.message}</p>
        </div>
      )}
    </section>
  );
}
