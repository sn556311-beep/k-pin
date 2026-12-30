export const SITE_URL = "https://k-pin-theta.vercel.app";
export const SITE_NAME = "K-Pin";
export const SITE_TITLE = "K-Pin | Korean Place Search & Naver Map Links";
export const OG_IMAGE_ALT =
  "K-Pin — Korean Place Search & Naver Map Links in One Tap";

export const GITHUB_ISSUES_URL =
  "https://github.com/sn556311-beep/k-pin/issues";

/**
 * TEMPORARY FEATURE FLAG — screenshot upload is hidden by default.
 *
 * Without GEMINI_API_KEY, /api/resolve-image returns a fixed "Onion Seongsu"
 * demo place for any image. Once the Gemini API key is connected
 * (planned: 2027-01-12), set NEXT_PUBLIC_ENABLE_IMAGE_UPLOAD=true in Vercel
 * (and .env.local) and redeploy to bring the upload, paste-image and
 * drag-and-drop UI back. The /api/resolve-image route itself is kept intact.
 */
export const IMAGE_UPLOAD_ENABLED =
  process.env.NEXT_PUBLIC_ENABLE_IMAGE_UPLOAD === "true";

export const SITE_DESCRIPTION = IMAGE_UPLOAD_ENABLED
  ? "Search Korean spots with English typos, paste Google Maps links, or drop IG screenshots to open them in Naver Map in one tap. No account required."
  : "Search Korean spots with English typos or paste Google Maps links to open them in Naver Map in one tap. No account required.";
