# K-Pin

**Instagram & Google Maps to Naver Map in 1 Tap — No Account Needed**

K-Pin is a mobile-first travel utility built with **Next.js (App Router, TypeScript)**, **Tailwind CSS**, and **`@google/genai`** for foreign tourists visiting South Korea. Convert shortened Google Maps links (`maps.app.goo.gl/...`) or Instagram/TikTok screenshots into exact Korean business names and iOS Safari-safe Naver Map deep links (`nmap://` + browser fallback) without needing a Korean phone number or Naver account.

---

## Features

- **100% English Mobile-First UI** (`max-w-[480px]` centered container)
- **Tab 1 — Google Maps Link Converter (`POST /api/resolve-maps`)**
  - SSRF validation blocking `localhost`, `127.0.0.1`, `169.254.*`, `10.*`, `192.168.*`, and non-Google domains before fetching
  - 6-second `AbortController` redirect follower with mobile `User-Agent`
  - Extracts `/maps/place/<name>/`, `?q=`, `query=`, `@lat,lng`, and `!3d<lat>!4d<lng>`
  - Normalizes Korean business name, English name, Korean+English district, and Naver search query via Gemini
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
# Add GEMINI_API_KEY, GEMINI_MODEL, and NEXT_PUBLIC_APP_DOMAIN in Vercel Project Settings -> Environment Variables
npx vercel --prod
```
