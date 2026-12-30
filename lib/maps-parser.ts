const MOBILE_USER_AGENT =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";

const REDIRECT_TIMEOUT_MS = 6000;
const MAX_REDIRECT_HOPS = 6;

const MAPS_FETCH_HEADERS: Record<string, string> = {
  "User-Agent": MOBILE_USER_AGENT,
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9,ko;q=0.8",
};

function normalizeHostname(rawHostname: string): string {
  return rawHostname
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "");
}

/**
 * Extracts a URL from pasted input (supports mobile Google Maps "Share" text
 * that prepends place name / address lines before the URL).
 */
export function extractUrlCandidate(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const httpMatch = trimmed.match(/https?:\/\/[^\s<>"')]+/i);
  if (httpMatch?.[0]) {
    return httpMatch[0].replace(/[.,;!?]+$/, "");
  }

  // Support bare domain paste without protocol (e.g. "maps.app.goo.gl/abc123")
  const bareMatch = trimmed.match(
    /(?:maps\.app\.goo\.gl|goo\.gl\/maps|(?:www\.|maps\.)?google\.[a-z.]{2,6}\/maps)[^\s<>"')]*/i
  );
  if (bareMatch?.[0]) {
    return `https://${bareMatch[0].replace(/[.,;!?]+$/, "")}`;
  }

  // Return trimmed string so URL validator can classify invalid/SSRF URLs accurately
  return trimmed;
}

/**
 * Blocks localhost, loopback, link-local, cloud metadata, and private RFC1918 / IPv6 addresses.
 */
export function isBlockedSsrfHost(rawHostname: string): boolean {
  const hostname = rawHostname
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "");

  if (!hostname) return true;

  // Localhost and internal hostnames
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".home.arpa")
  ) {
    return true;
  }

  // IPv6 loopback, unspecified, link-local, unique-local, or IPv4-mapped IPv6
  if (
    hostname === "::1" ||
    hostname === "::" ||
    hostname === "0:0:0:0:0:0:0:1" ||
    hostname === "0:0:0:0:0:0:0:0" ||
    hostname.startsWith("fe80:") ||
    (hostname.startsWith("fc") && hostname.includes(":")) ||
    (hostname.startsWith("fd") && hostname.includes(":")) ||
    hostname.startsWith("::ffff:")
  ) {
    return true;
  }

  // Single-integer decimal / hex / octal IP tricks (e.g. http://2130706433 or http://0x7f000001)
  if (/^\d+$/.test(hostname) || /^0x[0-9a-f]+$/i.test(hostname)) {
    return true;
  }

  // Dotted IPv4 literal check
  const ipv4Match = hostname.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const octets = ipv4Match.slice(1, 5).map((part) => Number.parseInt(part, 10));
    if (octets.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = octets;
    if (
      a === 0 || // 0.0.0.0/8
      a === 10 || // 10.0.0.0/8 private
      a === 127 || // 127.0.0.0/8 loopback
      (a === 169 && b === 254) || // 169.254.0.0/16 link-local / cloud metadata
      (a === 172 && b >= 16 && b <= 31) || // 172.16.0.0/12 private
      (a === 192 && b === 168) || // 192.168.0.0/16 private
      (a === 100 && b >= 64 && b <= 127) || // 100.64.0.0/10 CGNAT
      a >= 224 // multicast & reserved
    ) {
      return true;
    }
    // Block all raw IP addresses since Google Maps URLs always use domain names
    return true;
  }

  // Any remaining colon indicates an IPv6 literal
  if (hostname.includes(":")) {
    return true;
  }

  return false;
}

export function isAllowedGoogleMapsHost(rawHostname: string): boolean {
  const hostname = rawHostname.trim().toLowerCase().replace(/\.$/, "");
  if (
    hostname === "maps.app.goo.gl" ||
    hostname === "goo.gl" ||
    hostname === "g.co"
  ) {
    return true;
  }

  // Match google.com, www.google.com, maps.google.com, google.co.kr, maps.google.co.jp, etc.
  return /^(?:www\.|maps\.|m\.)?google\.(?:com?\.[a-z]{2}|[a-z]{2,3})$/.test(
    hostname
  );
}

export function isShortGoogleMapsHost(rawHostname: string): boolean {
  const hostname = normalizeHostname(rawHostname);
  return (
    hostname === "maps.app.goo.gl" ||
    hostname === "goo.gl" ||
    hostname === "g.co"
  );
}

/**
 * Host + path level allow-list for user-supplied Google Maps links.
 * Only actual Google Maps URLs are accepted:
 *  - maps.app.goo.gl/<short-code>
 *  - goo.gl/maps/... and g.co/maps/...
 *  - maps.google.com / maps.google.co.kr (any path on the Maps subdomain)
 *  - google.com/maps/... and www.google.com/maps/... (Maps path only)
 */
export function isAllowedGoogleMapsUrl(url: URL): boolean {
  const hostname = normalizeHostname(url.hostname);
  if (!isAllowedGoogleMapsHost(hostname)) return false;

  const path = url.pathname.toLowerCase();

  if (hostname === "maps.app.goo.gl") {
    return path.length > 1; // must carry a short code
  }

  if (hostname === "goo.gl" || hostname === "g.co") {
    return path === "/maps" || path.startsWith("/maps/");
  }

  if (hostname.startsWith("maps.")) {
    return path === "" || path === "/" || path.startsWith("/maps");
  }

  return path.startsWith("/maps");
}

/**
 * Validates a single redirect hop before it is followed or parsed.
 * Blocks non-http(s) schemes, credentials in URL, private/loopback hosts,
 * consent/bot walls, and any host that is not a Google host.
 */
export function isAllowedGoogleMapsHopUrl(url: URL): boolean {
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  if (url.username || url.password) return false;
  const hostname = normalizeHostname(url.hostname);
  if (isBlockedSsrfHost(hostname)) return false;
  if (isConsentOrBotWallUrl(url)) return false;
  return isAllowedGoogleMapsHost(hostname);
}

/**
 * True when a URL is a full Google Maps page (not a short link, not a Google
 * redirect wrapper), so it can be parsed immediately without another fetch.
 */
export function isLikelyGoogleMapsContentUrl(url: URL): boolean {
  const hostname = normalizeHostname(url.hostname);
  if (isShortGoogleMapsHost(hostname)) return false;
  if (!isAllowedGoogleMapsHost(hostname)) return false;

  const path = url.pathname.toLowerCase();
  if (path.startsWith("/maps")) return true;
  if (hostname.startsWith("maps.") && (path === "" || path === "/")) return true;
  return false;
}

export type UrlValidationResult =
  | { ok: true; url: URL }
  | { ok: false; status: number; code: string; message: string };

export function validateGoogleMapsInputUrl(rawInput: string): UrlValidationResult {
  const candidate = extractUrlCandidate(rawInput);
  if (!candidate) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_URL",
      message: "Please paste a Google Maps link first.",
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return {
      ok: false,
      status: 400,
      code: "INVALID_URL",
      message: "That doesn't look like a valid URL. Paste a Google Maps link (e.g., maps.app.goo.gl/...).",
    };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      ok: false,
      status: 400,
      code: "INVALID_URL",
      message: "Only standard http/https Google Maps links are supported.",
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_URL",
      message: "Invalid URL format.",
    };
  }

  if (isBlockedSsrfHost(parsed.hostname)) {
    return {
      ok: false,
      status: 400,
      code: "SSRF_BLOCKED",
      message: "Private or local network URLs are not allowed.",
    };
  }

  if (!isAllowedGoogleMapsUrl(parsed)) {
    return {
      ok: false,
      status: 400,
      code: "UNSUPPORTED_DOMAIN",
      message: "Please enter a Google Maps link (maps.app.goo.gl, goo.gl/maps, or google.com/maps).",
    };
  }

  return { ok: true, url: parsed };
}

export interface ExtractedMapsData {
  placeName: string;
  lat: number | null;
  lng: number | null;
  finalUrl: string;
}

function isValidLatLng(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function looksLikeCoordinateOnly(value: string): boolean {
  const cleaned = value.trim().replace(/^@/, "");
  if (!cleaned) return true;
  // Decimal pair: "37.5445, 127.0560" or viewport form "37.5445,127.0560,17z"
  if (
    /^-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?(?:\s*,\s*-?\d+(?:\.\d+)?z?)?$/.test(
      cleaned
    )
  ) {
    return true;
  }
  // DMS coordinates: 37°32'40.5"N 127°03'21.5"E
  if (/[°′'″"]\s*[NSns].*[°′'″"]\s*[EWew]/.test(cleaned)) {
    return true;
  }
  return false;
}

function safeDecodeSegment(segment: string): string {
  const plusAsSpace = segment.replace(/\+/g, " ");
  try {
    return decodeURIComponent(plusAsSpace).trim();
  } catch {
    return plusAsSpace.trim();
  }
}

export function isConsentOrBotWallUrl(url: URL): boolean {
  const host = normalizeHostname(url.hostname);
  const path = url.pathname.toLowerCase();
  return (
    host.startsWith("consent.google.") ||
    host.startsWith("accounts.google.") ||
    path.startsWith("/sorry") ||
    path.includes("/servicelogin")
  );
}

/**
 * Parses a Google Maps URL to extract place name and coordinates.
 */
export function parseGoogleMapsUrl(urlString: string): ExtractedMapsData | null {
  let url: URL;
  try {
    url = new URL(urlString);
  } catch {
    return null;
  }

  if (isBlockedSsrfHost(url.hostname) || isConsentOrBotWallUrl(url)) {
    return null;
  }

  // Only Google Maps hosts may be parsed (guards embedded `link=` / HTML redirects)
  if (!isAllowedGoogleMapsHost(url.hostname)) {
    return null;
  }

  // If still an unexpanded short link without query parameters, check for embedded `link=` param
  const embeddedLink = url.searchParams.get("link");
  if (embeddedLink && embeddedLink.startsWith("http")) {
    const nested = parseGoogleMapsUrl(embeddedLink);
    if (nested) return nested;
  }

  let lat: number | null = null;
  let lng: number | null = null;

  // 1. Prefer exact pin coordinates `!3d<lat>!4d<lng>` in path/data
  const fullHref = url.href;
  const pinMatches = Array.from(
    fullHref.matchAll(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/g)
  );
  if (pinMatches.length > 0) {
    const lastMatch = pinMatches[pinMatches.length - 1];
    const parsedLat = Number.parseFloat(lastMatch[1]);
    const parsedLng = Number.parseFloat(lastMatch[2]);
    if (isValidLatLng(parsedLat, parsedLng)) {
      lat = parsedLat;
      lng = parsedLng;
    }
  }

  // 2. Fallback to `@lat,lng` viewport coordinates
  if (lat === null || lng === null) {
    const atMatch = fullHref.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
    if (atMatch) {
      const parsedLat = Number.parseFloat(atMatch[1]);
      const parsedLng = Number.parseFloat(atMatch[2]);
      if (isValidLatLng(parsedLat, parsedLng)) {
        lat = parsedLat;
        lng = parsedLng;
      }
    }
  }

  // 3. Fallback to query coordinate parameters (`ll=`, `center=`, or coordinate `q=`)
  if (lat === null || lng === null) {
    for (const key of ["ll", "center", "q", "query"]) {
      const val = url.searchParams.get(key);
      if (!val) continue;
      const coordMatch = val
        .trim()
        .match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
      if (coordMatch) {
        const parsedLat = Number.parseFloat(coordMatch[1]);
        const parsedLng = Number.parseFloat(coordMatch[2]);
        if (isValidLatLng(parsedLat, parsedLng)) {
          lat = parsedLat;
          lng = parsedLng;
          break;
        }
      }
    }
  }

  // Extract place name
  let placeName = "";

  // Pattern A: /maps/place/<name>/...
  const placePathMatch = url.pathname.match(/\/maps\/place\/([^/]+)/i);
  if (placePathMatch?.[1]) {
    const decoded = safeDecodeSegment(placePathMatch[1]);
    if (decoded && !decoded.startsWith("data=") && !looksLikeCoordinateOnly(decoded)) {
      placeName = decoded;
    }
  }

  // Pattern B: /maps/search/<name>/...
  if (!placeName) {
    const searchPathMatch = url.pathname.match(/\/maps\/search\/([^/]+)/i);
    if (searchPathMatch?.[1]) {
      const decoded = safeDecodeSegment(searchPathMatch[1]);
      if (
        decoded &&
        decoded.toLowerCase() !== "api=1" &&
        !decoded.startsWith("data=") &&
        !looksLikeCoordinateOnly(decoded)
      ) {
        placeName = decoded;
      }
    }
  }

  // Pattern C: `?q=`, `query=`, `destination=`
  if (!placeName) {
    for (const param of ["q", "query", "destination"]) {
      const rawVal = url.searchParams.get(param)?.trim();
      if (
        rawVal &&
        !looksLikeCoordinateOnly(rawVal) &&
        !/^https?:\/\//i.test(rawVal)
      ) {
        placeName = rawVal;
        break;
      }
    }
  }

  if (!placeName) {
    return null;
  }

  return {
    placeName,
    lat,
    lng,
    finalUrl: url.href,
  };
}

function extractExpandedMapsUrlFromHtml(html: string): string | null {
  const unescaped = html
    .replace(/&amp;/g, "&")
    .replace(/\\u0026/g, "&")
    .replace(/\\u003d/g, "=")
    .replace(/\\\//g, "/");

  const directMatch = unescaped.match(
    /https:\/\/(?:www\.|maps\.)?google\.[a-z.]+\/maps\/(?:place|search)\/[^\s"'<>\\]+/i
  );
  if (directMatch?.[0]) {
    return directMatch[0];
  }

  const encodedMatch = unescaped.match(
    /https%3A%2F%2F(?:www\.|maps\.)?google\.[a-z.]+%2Fmaps%2F[^\s"'<>\\&]+/i
  );
  if (encodedMatch?.[0]) {
    try {
      return decodeURIComponent(encodedMatch[0]);
    } catch {
      return null;
    }
  }

  return null;
}

async function fetchMapsHop(url: URL, timeoutMs: number): Promise<Response | null> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url.href, {
      method: "GET",
      redirect: "manual",
      signal: controller.signal,
      headers: MAPS_FETCH_HEADERS,
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Follows Google Maps redirects manually (redirect: "manual") with an overall
 * 6-second timeout and mobile User-Agent. Every hop is re-validated against the
 * Google Maps host allow-list and the SSRF block-list before it is followed,
 * and the chain is capped at MAX_REDIRECT_HOPS.
 *
 * Returns the place name and coordinates parsed from the final URL (or from an
 * HTML redirect page served by Firebase Dynamic Links).
 */
export async function resolveGoogleMapsLink(
  validatedUrl: URL
): Promise<ExtractedMapsData | null> {
  // If input is already a full Google Maps URL with extractable place name + coords,
  // keep a pre-parsed fallback in case server-side fetch hits a regional consent wall.
  const preParsed = !isShortGoogleMapsHost(validatedUrl.hostname)
    ? parseGoogleMapsUrl(validatedUrl.href)
    : null;

  const deadline = Date.now() + REDIRECT_TIMEOUT_MS;
  let currentUrl = validatedUrl;

  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop += 1) {
    // A hop that already landed on a full Google Maps page can be parsed without fetching.
    if (hop > 0 && isLikelyGoogleMapsContentUrl(currentUrl)) {
      const parsed = parseGoogleMapsUrl(currentUrl.href);
      if (parsed) return parsed;
    }

    const remaining = deadline - Date.now();
    if (remaining <= 0) break;

    const response = await fetchMapsHop(currentUrl, remaining);
    if (!response) break;

    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && location) {
      try {
        await response.body?.cancel();
      } catch {
        // Ignore body cancel failures
      }

      let nextUrl: URL;
      try {
        nextUrl = new URL(location, currentUrl);
      } catch {
        break;
      }

      // Validate every hop before following it (SSRF + Google-only allow-list + loop cap)
      if (!isAllowedGoogleMapsHopUrl(nextUrl)) break;

      // Parse only real Google Maps pages; skip Google redirect wrappers like /url?q=
      if (isLikelyGoogleMapsContentUrl(nextUrl)) {
        const parsedFromHop = parseGoogleMapsUrl(nextUrl.href);
        if (parsedFromHop) return parsedFromHop;
      }

      currentUrl = nextUrl;
      continue;
    }

    // Non-redirect response: defense-in-depth checks before parsing this URL
    if (isBlockedSsrfHost(currentUrl.hostname)) return null;
    if (isConsentOrBotWallUrl(currentUrl)) return preParsed;

    const parsedFromCurrent = parseGoogleMapsUrl(currentUrl.href);
    if (parsedFromCurrent) return parsedFromCurrent;

    // Some Firebase Dynamic Links (`maps.app.goo.gl`) serve an HTML redirect page on mobile UA
    const contentType = response.headers.get("content-type") || "";
    if (response.ok && contentType.includes("text/html")) {
      let bodyText = "";
      try {
        bodyText = (await response.text()).slice(0, 65536);
      } catch {
        bodyText = "";
      }

      // Detect CAPTCHA / consent interstitials in HTML
      if (
        bodyText.includes("consent.google.com") &&
        !bodyText.includes("/maps/place/")
      ) {
        return preParsed;
      }

      const embeddedUrl = extractExpandedMapsUrlFromHtml(bodyText);
      if (embeddedUrl) {
        try {
          const embedded = new URL(embeddedUrl);
          if (isAllowedGoogleMapsHopUrl(embedded)) {
            const parsedFromHtml = parseGoogleMapsUrl(embedded.href);
            if (parsedFromHtml) return parsedFromHtml;
          }
        } catch {
          // Ignore malformed embedded URLs
        }
      }
    }

    break;
  }

  return preParsed;
}
