# K-Pin

**Instagram & Google Maps to Naver Map in 1 Tap — No Account Needed**

K-Pin is a mobile-first travel utility built with **Next.js (App Router, TypeScript)**, **Tailwind CSS**, and **`@google/genai`** for foreign tourists visiting South Korea. Convert shortened Google Maps links (`maps.app.goo.gl/...`) or Instagram/TikTok screenshots into exact Korean business names and iOS Safari-safe Naver Map deep links (`nmap://` + browser fallback) without needing a Korean phone number or Naver account.

---

## Features

- **100% English Mobile-First UI** (`max-w-[480px]` centered container)
- **Tab 1 — Google Maps Link Converter (`POST /api/resolve-maps`)**
  - URL validator blocks `localhost`, loopback, link-local, cloud metadata, private RFC1918 / IPv6 and raw-IP hosts, and only accepts Google Maps URLs (`maps.app.goo.gl/<code>`, `goo.gl/maps/...`, `g.co/maps/...`, `maps.google.*`, `google.*/maps/...`)
  - Manual redirect follower (`redirect: "manual"`): every hop is re-validated against the SSRF block-list and Google host allow-list, capped at 6 hops with a 6-second overall timeout and mobile `User-Agent`
  - Extracts `/maps/place/<name>/`, `?q=`, `query=`, `@lat,lng`, `!3d<lat>!4d<lng>`, `ll=`, and `center=`
  - **Kakao Local API (`KAKAO_REST_API_KEY`, server-side)**: keyword search (`/v2/local/search/keyword.json`) near the extracted coordinates, then `coord2address.json` for the road-name address. English-only names with 0 Kakao results fall back to OSM Nominatim (`countrycodes=kr`, `User-Agent: K-Pin/1.0`) for coordinates, then Kakao Local again
  - Returns Korean business name + road address + coordinates, so the Result Card can open Naver Map App (`nmap://`) and Web search directly. Without `KAKAO_REST_API_KEY` it degrades to Gemini normalization / Preview Mode
  - Graceful `422 REDIRECT_PARSE_FAILED` recovery banner with **Manual Place Name Input** (`POST /api/resolve-text`) and **Upload Screenshot Instead**
- **Tab 2 — Instagram / Map Screenshot Scanner (`POST /api/resolve-image`)**
  - Client-side HTML `<canvas>` resizing & JPEG compression (`max-width: 1280px`, quality `0.8`, `< 2MB`)
  - Structured JSON extraction via Gemini Vision (`@google/genai`)
- **iOS Safari-Safe Naver Map Launchers**
  - Separate `Open in Naver Map App` (`nmap://place` or `nmap://search`) and `Open in Browser` (`https://map.naver.com/p/search/...`) buttons — zero fragile JS `setTimeout` scheme auto-redirects
- **Accountless Saved Pins (`localStorage`)**
  - Stored locally under `kpin_saved_places_v1` with inline 1-line editable trip memos, `[App]` & `[Web]` quick-launchers, and 1-tap Korean name copy
- **Validation Event Logging (`@vercel/analytics`)**
  - Tracks `convert_success`, `convert_error`, `naver_map_click`, `pin_saved`, and one-time `pins_milestone_3_saved` (`kpin_milestone_3_fired` flag)

---

## Environment Setup (`.env.local`)

1. Copy `.env.example` to `.env.local`:

   ```bash
   cp .env.example .env.local
   ```

2. Configure your environment variables in `.env.local`:

   ```env
   # Required: Free-tier Gemini API key from Google AI Studio (https://aistudio.google.com/apikey)
   GEMINI_API_KEY=your_google_ai_studio_api_key_here

   # Optional (Stage 1): Kakao Local REST API key — enables Korean name + road address lookup
   # https://developers.kakao.com/console/app  (server-side only, never expose to the browser)
   KAKAO_REST_API_KEY=

   # Configurable Gemini model (default: gemini-3.5-flash-lite)
   GEMINI_MODEL=gemini-3.5-flash-lite

   # Public domain passed as `appname` parameter in Naver Map `nmap://` deep links
   NEXT_PUBLIC_APP_DOMAIN=kpin.vercel.app
   ```

---

## Run Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000` on mobile or desktop.

---

## Production Build & Type Check

```bash
npm run typecheck
npm run build
npm start
```

---

## Deploy to Vercel

```bash
npx vercel
# Add GEMINI_API_KEY, KAKAO_REST_API_KEY (optional), GEMINI_MODEL, and NEXT_PUBLIC_APP_DOMAIN in Vercel Project Settings -> Environment Variables
npx vercel --prod
```
