import test from "node:test";
import assert from "node:assert/strict";

import {
  extractUrlCandidate,
  isAllowedGoogleMapsHopUrl,
  isAllowedGoogleMapsUrl,
  isBlockedSsrfHost,
  parseGoogleMapsUrl,
  resolveGoogleMapsLink,
  validateGoogleMapsInputUrl,
} from "../lib/maps-parser.ts";
import {
  buildAreaFromKoreanAddress,
  buildResultFromKeywordDoc,
  geocodeWithNominatim,
  isInKoreaBounds,
  isLatinOnlyQuery,
  resolvePlaceWithKakaoLocal,
  NOMINATIM_USER_AGENT,
} from "../lib/kakao-local.ts";

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
    ...init,
  });
}

function redirectResponse(location: string, status = 302): Response {
  return new Response(null, { status, headers: { location } });
}

async function withMockFetch<T>(
  handler: (url: string, init?: RequestInit) => Response | Promise<Response>,
  run: () => Promise<T>
): Promise<T> {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (
    input: RequestInfo | URL,
    init?: RequestInit
  ): Promise<Response> => {
    const url = typeof input === "string" ? input : input.toString();
    return handler(url, init);
  }) as typeof fetch;
  try {
    return await run();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

// ---------------------------------------------------------------------------
// maps-parser: URL extraction, SSRF blocking, Google-only allow-list
// ---------------------------------------------------------------------------

test("extractUrlCandidate pulls URL out of mobile share text", () => {
  const shared = "Cafe Onion Seongsu\nhttps://maps.app.goo.gl/abc123?g_st=ic";
  assert.equal(
    extractUrlCandidate(shared),
    "https://maps.app.goo.gl/abc123?g_st=ic"
  );
  assert.equal(
    extractUrlCandidate("maps.app.goo.gl/xyz789"),
    "https://maps.app.goo.gl/xyz789"
  );
});

test("isBlockedSsrfHost blocks private, loopback, link-local and raw IP hosts", () => {
  const blocked = [
    "localhost",
    "foo.localhost",
    "127.0.0.1",
    "10.0.0.5",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.0.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "[::1]",
    "::1",
    "fe80::1",
    "fc00::1",
    "fd12:3456::1",
    "::ffff:127.0.0.1",
    "2130706433",
    "0x7f000001",
    "8.8.8.8",
    "metadata.google.internal",
  ];
  for (const host of blocked) {
    assert.equal(isBlockedSsrfHost(host), true, `expected blocked: ${host}`);
  }
  assert.equal(isBlockedSsrfHost("maps.app.goo.gl"), false);
  assert.equal(isBlockedSsrfHost("www.google.com"), false);
});

test("validateGoogleMapsInputUrl accepts Google Maps links only", () => {
  const valid = [
    "https://maps.app.goo.gl/abc123",
    "https://goo.gl/maps/xyz789",
    "https://g.co/maps/abc",
    "https://www.google.com/maps/place/Cafe+Onion/@37.5445,127.0560,17z",
    "https://google.com/maps/place/Onion",
    "https://maps.google.com/?q=Onion+Seongsu",
    "https://maps.google.com/maps?q=37.5445,127.0560",
    "https://maps.google.co.kr/?q=Onion",
    "https://www.google.co.kr/maps/search/Onion",
  ];
  for (const input of valid) {
    const result = validateGoogleMapsInputUrl(input);
    assert.equal(result.ok, true, `expected valid: ${input}`);
  }

  const ssrf = [
    "http://127.0.0.1/maps/place/X",
    "http://localhost:3000/maps",
    "http://169.254.169.254/latest/meta-data",
    "http://[::1]/maps",
    "http://2130706433/maps",
  ];
  for (const input of ssrf) {
    const result = validateGoogleMapsInputUrl(input);
    assert.equal(result.ok, false, `expected blocked: ${input}`);
    if (!result.ok) assert.equal(result.code, "SSRF_BLOCKED");
  }

  const notGoogleMaps = [
    "https://evil.example/maps/place/X",
    "https://maps.app.goo.gl.evil.example/abc",
    "https://google.com.evil.example/maps/place/X",
    "https://www.google.com/search?q=Onion", // not a /maps path
    "https://google.com/url?q=https://maps.app.goo.gl/abc",
    "https://goo.gl/abc123", // legacy goo.gl, not /maps
    "https://maps.app.goo.gl/", // short host without a code
    "javascript:alert(1)",
    "https://user:pass@maps.app.goo.gl/abc",
    "https://evil.example/?link=https://maps.app.goo.gl/abc",
  ];
  for (const input of notGoogleMaps) {
    const result = validateGoogleMapsInputUrl(input);
    assert.equal(result.ok, false, `expected rejected: ${input}`);
  }
});

test("isAllowedGoogleMapsUrl enforces host + path rules", () => {
  assert.equal(isAllowedGoogleMapsUrl(new URL("https://maps.app.goo.gl/abc")), true);
  assert.equal(isAllowedGoogleMapsUrl(new URL("https://goo.gl/maps/abc")), true);
  assert.equal(isAllowedGoogleMapsUrl(new URL("https://goo.gl/abc")), false);
  assert.equal(isAllowedGoogleMapsUrl(new URL("https://www.google.com/maps")), true);
  assert.equal(isAllowedGoogleMapsUrl(new URL("https://www.google.com/")), false);
  assert.equal(isAllowedGoogleMapsUrl(new URL("https://maps.google.com/")), true);
  assert.equal(isAllowedGoogleMapsUrl(new URL("https://maps.google.com/robots.txt")), false);
});

test("isAllowedGoogleMapsHopUrl rejects non-Google, private and consent hosts", () => {
  assert.equal(isAllowedGoogleMapsHopUrl(new URL("https://maps.google.com/maps/place/X")), true);
  assert.equal(isAllowedGoogleMapsHopUrl(new URL("https://www.google.com/url?q=x")), true);
  assert.equal(isAllowedGoogleMapsHopUrl(new URL("https://evil.example/maps")), false);
  assert.equal(isAllowedGoogleMapsHopUrl(new URL("http://127.0.0.1/maps")), false);
  assert.equal(isAllowedGoogleMapsHopUrl(new URL("https://consent.google.com/save")), false);
  assert.equal(isAllowedGoogleMapsHopUrl(new URL("https://accounts.google.com/ServiceLogin")), false);
  assert.equal(isAllowedGoogleMapsHopUrl(new URL("http://maps.google.com/maps")), true);
  assert.equal(isAllowedGoogleMapsHopUrl(new URL("javascript:alert(1)")), false);
});

// ---------------------------------------------------------------------------
// maps-parser: coordinate + place extraction
// ---------------------------------------------------------------------------

test("parseGoogleMapsUrl prefers exact pin !3d!4d over @lat,lng", () => {
  const url =
    "https://www.google.com/maps/place/Cafe+Onion+Seongsu/@37.5,127.0,17z/data=!4m6!3m5!1s0x0:0x0!8m2!3d37.5447608!4d127.058199";
  const parsed = parseGoogleMapsUrl(url);
  assert.ok(parsed);
  assert.equal(parsed.placeName, "Cafe Onion Seongsu");
  assert.equal(parsed.lat, 37.5447608);
  assert.equal(parsed.lng, 127.058199);
});

test("parseGoogleMapsUrl falls back to @lat,lng", () => {
  const parsed = parseGoogleMapsUrl(
    "https://www.google.com/maps/place/%EC%96%B4%EB%8B%88%EC%96%B8+%EC%84%B1%EC%88%98/@37.5445,127.0560,17z"
  );
  assert.ok(parsed);
  assert.equal(parsed.placeName, "어니언 성수");
  assert.equal(parsed.lat, 37.5445);
  assert.equal(parsed.lng, 127.056);
});

test("parseGoogleMapsUrl extracts q=, ll= and center= coordinates", () => {
  const fromQ = parseGoogleMapsUrl(
    "https://maps.google.com/?q=Onion+Seongsu&ll=37.5445,127.0560"
  );
  assert.ok(fromQ);
  assert.equal(fromQ.placeName, "Onion Seongsu");
  assert.equal(fromQ.lat, 37.5445);
  assert.equal(fromQ.lng, 127.056);

  const fromCenter = parseGoogleMapsUrl(
    "https://maps.google.co.kr/maps/search/Onion?center=37.55,127.06"
  );
  assert.ok(fromCenter);
  assert.equal(fromCenter.lat, 37.55);
  assert.equal(fromCenter.lng, 127.06);

  const searchPath = parseGoogleMapsUrl(
    "https://www.google.com/maps/search/%EC%96%B4%EB%8B%88%EC%96%B8+%EC%84%B1%EC%88%98?q=37.5445,127.0560"
  );
  assert.ok(searchPath);
  assert.equal(searchPath.placeName, "어니언 성수");
  assert.equal(searchPath.lat, 37.5445);
  assert.equal(searchPath.lng, 127.056);
});

test("parseGoogleMapsUrl rejects non-Google hosts and consent walls", () => {
  assert.equal(
    parseGoogleMapsUrl("https://evil.example/maps/place/Onion/@37.5,127.0"),
    null
  );
  assert.equal(
    parseGoogleMapsUrl("https://consent.google.com/save?continue=x"),
    null
  );
  assert.equal(
    parseGoogleMapsUrl("https://www.google.com/maps/place/@37.5,127.0"),
    null
  );
});

test("parseGoogleMapsUrl handles nested link= parameter on Google hosts", () => {
  const parsed = parseGoogleMapsUrl(
    "https://maps.google.com/?link=https%3A%2F%2Fwww.google.com%2Fmaps%2Fplace%2FCafe%2BOnion%2F%4037.5445%2C127.0560"
  );
  assert.ok(parsed);
  assert.equal(parsed.placeName, "Cafe Onion");
  assert.equal(parsed.lat, 37.5445);
});

test("parseGoogleMapsUrl does not treat a Google /url?q= wrapper target as a place name", () => {
  assert.equal(
    parseGoogleMapsUrl(
      "https://www.google.com/url?q=https://maps.google.com/maps/place/Cafe+Onion/@37.5,127.0"
    ),
    null
  );
});

test("resolveGoogleMapsLink follows a Google /url?q= wrapper hop instead of parsing it", async () => {
  const fetched: string[] = [];
  const result = await withMockFetch(
    (url) => {
      fetched.push(url);
      if (url.startsWith("https://maps.app.goo.gl/abc")) {
        return redirectResponse(
          "https://www.google.com/url?q=https://www.google.com/maps/place/Cafe+Onion/@37.5445,127.0560,17z"
        );
      }
      if (url.startsWith("https://www.google.com/url?q=")) {
        return redirectResponse(
          "https://www.google.com/maps/place/Cafe+Onion/@37.5445,127.0560,17z"
        );
      }
      throw new Error(`unexpected fetch: ${url}`);
    },
    async () => resolveGoogleMapsLink(new URL("https://maps.app.goo.gl/abc"))
  );
  assert.ok(result);
  assert.equal(result.placeName, "Cafe Onion");
  assert.equal(result.lat, 37.5445);
  assert.equal(fetched.length, 2);
});

// ---------------------------------------------------------------------------
// maps-parser: manual redirect following (per-hop validation)
// ---------------------------------------------------------------------------

test("resolveGoogleMapsLink follows 302 hops manually and validates each hop", async () => {
  const calls: Array<{ url: string; redirect?: RequestRedirect }> = [];
  const result = await withMockFetch(
    (url, init) => {
      calls.push({ url, redirect: init?.redirect });
      if (url.startsWith("https://maps.app.goo.gl/abc")) {
        return redirectResponse(
          "https://www.google.com/maps/place/Cafe+Onion+Seongsu/@37.5,127.0,17z/data=!3d37.5447608!4d127.058199"
        );
      }
      throw new Error(`unexpected fetch: ${url}`);
    },
    async () =>
      resolveGoogleMapsLink(new URL("https://maps.app.goo.gl/abc"))
  );

  assert.ok(result);
  assert.equal(result.placeName, "Cafe Onion Seongsu");
  assert.equal(result.lat, 37.5447608);
  assert.equal(result.lng, 127.058199);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].redirect, "manual");
});

test("resolveGoogleMapsLink stops when a redirect hop leaves Google domains", async () => {
  let hops = 0;
  const result = await withMockFetch(
    () => {
      hops += 1;
      return redirectResponse("https://evil.example/maps/place/Steal/@37.5,127.0");
    },
    async () => resolveGoogleMapsLink(new URL("https://maps.app.goo.gl/abc"))
  );
  assert.equal(result, null);
  assert.equal(hops, 1); // never fetched the non-Google target
});

test("resolveGoogleMapsLink stops on SSRF targets and consent walls", async () => {
  let hits = 0;
  await withMockFetch(
    () => {
      hits += 1;
      return redirectResponse("http://169.254.169.254/latest/meta-data");
    },
    async () => resolveGoogleMapsLink(new URL("https://maps.app.goo.gl/abc"))
  );
  assert.equal(hits, 1);

  const consent = await withMockFetch(
    () => redirectResponse("https://consent.google.com/save?continue=x"),
    async () => resolveGoogleMapsLink(new URL("https://maps.app.goo.gl/abc"))
  );
  assert.equal(consent, null);
});

test("resolveGoogleMapsLink caps redirect loops at 6 hops", async () => {
  let hops = 0;
  const result = await withMockFetch(
    () => {
      hops += 1;
      return redirectResponse(`https://goo.gl/maps/loop${hops}`);
    },
    async () => resolveGoogleMapsLink(new URL("https://maps.app.goo.gl/abc"))
  );
  assert.equal(result, null);
  assert.ok(hops <= 7, `unexpected hop count ${hops}`);
});

test("resolveGoogleMapsLink reads embedded URL from Firebase Dynamic Link HTML", async () => {
  const html = `<html><body><a href="https://www.google.com/maps/place/Cafe+Onion/@37.5445,127.0560,17z">open</a></body></html>`;
  const result = await withMockFetch(
    () =>
      new Response(html, {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      }),
    async () => resolveGoogleMapsLink(new URL("https://maps.app.goo.gl/abc"))
  );
  assert.ok(result);
  assert.equal(result.placeName, "Cafe Onion");
  assert.equal(result.lat, 37.5445);
  assert.equal(result.lng, 127.056);
});

test("resolveGoogleMapsLink keeps pre-parsed data when a full URL fetch hits a consent wall", async () => {
  const result = await withMockFetch(
    () => redirectResponse("https://consent.google.com/save?continue=x"),
    async () =>
      resolveGoogleMapsLink(
        new URL(
          "https://www.google.com/maps/place/Cafe+Onion/@37.5445,127.0560,17z"
        )
      )
  );
  assert.ok(result);
  assert.equal(result.placeName, "Cafe Onion");
});

// ---------------------------------------------------------------------------
// kakao-local: pure helpers
// ---------------------------------------------------------------------------

test("buildAreaFromKoreanAddress derives Korean dong and English area", () => {
  const seongsu = buildAreaFromKoreanAddress("서울 성동구 성수동2가 277-135");
  assert.equal(seongsu.koreanArea, "성수동2가");
  assert.equal(seongsu.englishArea, "Seongsu-dong");
  assert.equal(seongsu.area, "성수동2가 (Seongsu-dong)");

  const dachi = buildAreaFromKoreanAddress("서울 강남구 대치동 1019-13");
  assert.equal(dachi.koreanArea, "대치동");
  assert.equal(dachi.englishArea, "Daechi-dong");

  const anguk = buildAreaFromKoreanAddress("서울 종로구 계동 146-1");
  assert.equal(anguk.koreanArea, "계동");
  assert.equal(anguk.englishArea, "Anguk");

  const unknown = buildAreaFromKoreanAddress("전북특별자치도 익산시 여산면 옥금동길 13-1");
  assert.equal(unknown.koreanArea, "여산면");
  assert.equal(unknown.englishArea, "South Korea");
  assert.equal(unknown.area, "여산면");
});

test("isLatinOnlyQuery and Korea bounds helpers", () => {
  assert.equal(isLatinOnlyQuery("Onion Seongsu"), true);
  assert.equal(isLatinOnlyQuery("어니언 성수"), false);
  assert.equal(isLatinOnlyQuery("어니언 Seongsu"), false);
  assert.equal(isInKoreaBounds(37.5445, 127.056), true);
  assert.equal(isInKoreaBounds(35.1796, 129.0756), true); // Busan
  assert.equal(isInKoreaBounds(48.8566, 2.3522), false); // Paris
});

test("buildResultFromKeywordDoc maps Kakao keyword document to ResolvedPlace fields", () => {
  const result = buildResultFromKeywordDoc(
    {
      place_name: "어니언 성수",
      address_name: "서울 성동구 성수동2가 277-135",
      road_address_name: "서울 성동구 아차산로9길 8",
      x: "127.05819900951983",
      y: "37.54476077567393",
    },
    { query: "Onion Seongsu", matchedVia: "kakao_keyword" }
  );
  assert.ok(result);
  assert.equal(result.koreanName, "어니언 성수");
  assert.equal(result.englishName, "Onion Seongsu");
  assert.equal(result.roadAddress, "서울 성동구 아차산로9길 8");
  assert.equal(result.searchQuery, "어니언 성수");
  assert.equal(result.lat, 37.54476077567393);
  assert.equal(result.lng, 127.05819900951983);
  assert.equal(result.confidence, "high");

  // Korean query keeps the Korean place name as englishName too
  const koreanQuery = buildResultFromKeywordDoc(
    { place_name: "어니언 성수", address_name: "서울 성동구 성수동2가 277-135" },
    { query: "어니언 성수", matchedVia: "kakao_keyword" }
  );
  assert.ok(koreanQuery);
  assert.equal(koreanQuery.englishName, "어니언 성수");
});

// ---------------------------------------------------------------------------
// kakao-local: mock-backed flows
// ---------------------------------------------------------------------------

test("resolvePlaceWithKakaoLocal returns null without KAKAO_REST_API_KEY", async () => {
  const saved = process.env.KAKAO_REST_API_KEY;
  delete process.env.KAKAO_REST_API_KEY;
  let called = 0;
  try {
    const result = await withMockFetch(
      () => {
        called += 1;
        return jsonResponse({ documents: [] });
      },
      async () => resolvePlaceWithKakaoLocal({ query: "Onion Seongsu" })
    );
    assert.equal(result, null);
    assert.equal(called, 0);
  } finally {
    if (saved !== undefined) process.env.KAKAO_REST_API_KEY = saved;
  }
});

test("resolvePlaceWithKakaoLocal uses Kakao keyword search near Google coordinates", async () => {
  const calls: Array<{ url: string; auth: string | null }> = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input.toString();
    const headers = new Headers(init?.headers);
    calls.push({ url, auth: headers.get("Authorization") });
    assert.equal(init?.redirect, undefined);

    if (url.startsWith("https://dapi.kakao.com/v2/local/search/keyword.json")) {
      const params = new URL(url).searchParams;
      assert.equal(params.get("query"), "Cafe Onion Anguk");
      assert.equal(params.get("x"), "126.986167"); // longitude
      assert.equal(params.get("y"), "37.579178"); // latitude
      assert.equal(params.get("sort"), "distance");
      return jsonResponse({
        documents: [
          {
            place_name: "어니언 안국",
            address_name: "서울 종로구 계동 146-1",
            road_address_name: "서울 종로구 계동길 5",
            x: "126.98657365849033",
            y: "37.57763190416756",
            distance: "120",
          },
        ],
      });
    }
    throw new Error(`unexpected fetch: ${url}`);
  }) as typeof fetch;

  const result = await resolvePlaceWithKakaoLocal(
    { query: "Cafe Onion Anguk", lat: 37.579178, lng: 126.986167 },
    { apiKey: "test-kakao-key", fetchImpl }
  );

  assert.ok(result);
  assert.equal(result.matchedVia, "kakao_keyword");
  assert.equal(result.koreanName, "어니언 안국");
  assert.equal(result.englishName, "Cafe Onion Anguk");
  assert.equal(result.roadAddress, "서울 종로구 계동길 5");
  assert.equal(result.area, "계동 (Anguk)");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].auth, "KakaoAK test-kakao-key");
});

test("resolvePlaceWithKakaoLocal falls back to OSM Nominatim then Kakao for English-only names", async () => {
  const calls: string[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input.toString();
    calls.push(url);

    if (url.startsWith("https://dapi.kakao.com/v2/local/search/keyword.json")) {
      const params = new URL(url).searchParams;
      const query = params.get("query");
      const hasCoords = params.has("x") && params.has("y");
      if (query === "Onion Seongsu" && !hasCoords) {
        return jsonResponse({ documents: [] }); // 0 results without coordinates
      }
      if (query === "Onion Seongsu" && hasCoords) {
        assert.equal(params.get("x"), "127.0582322");
        assert.equal(params.get("y"), "37.5447135");
        return jsonResponse({
          documents: [
            {
              place_name: "어니언 성수",
              address_name: "서울 성동구 성수동2가 277-135",
              road_address_name: "서울 성동구 아차산로9길 8",
              x: "127.05819900951983",
              y: "37.54476077567393",
            },
          ],
        });
      }
      return jsonResponse({ documents: [] });
    }

    if (url.startsWith("https://nominatim.openstreetmap.org/search")) {
      const params = new URL(url).searchParams;
      assert.equal(params.get("countrycodes"), "kr");
      assert.equal(params.get("format"), "jsonv2");
      const headers = new Headers(init?.headers);
      assert.equal(headers.get("User-Agent"), NOMINATIM_USER_AGENT);
      return jsonResponse([
        {
          lat: "37.5447135",
          lon: "127.0582322",
          name: "Cafe ONION",
          display_name: "Cafe ONION, Seoul, South Korea",
        },
      ]);
    }

    throw new Error(`unexpected fetch: ${url}`);
  }) as typeof fetch;

  const result = await resolvePlaceWithKakaoLocal(
    { query: "Onion Seongsu" },
    { apiKey: "test-kakao-key", fetchImpl }
  );

  assert.ok(result);
  assert.equal(result.matchedVia, "osm_then_kakao");
  assert.equal(result.koreanName, "어니언 성수");
  assert.equal(result.roadAddress, "서울 성동구 아차산로9길 8");
  assert.ok(
    calls.some((u) => u.startsWith("https://nominatim.openstreetmap.org/search"))
  );
  assert.ok(
    calls.some(
      (u) =>
        u.startsWith("https://dapi.kakao.com/v2/local/search/keyword.json") &&
        u.includes("x=127.0582322")
    )
  );
});

test("resolvePlaceWithKakaoLocal uses coord2address when keyword search returns 0 with coordinates", async () => {
  const calls: string[] = [];
  const fetchImpl = (async (input: RequestInfo | URL) => {
    const url = input.toString();
    calls.push(url);
    if (url.startsWith("https://dapi.kakao.com/v2/local/search/keyword.json")) {
      return jsonResponse({ documents: [] });
    }
    if (url.startsWith("https://dapi.kakao.com/v2/local/geo/coord2address.json")) {
      const params = new URL(url).searchParams;
      assert.equal(params.get("x"), "127.055988");
      assert.equal(params.get("y"), "37.544582");
      assert.equal(params.get("input_coord"), "WGS84");
      return jsonResponse({
        documents: [
          {
            road_address: {
              address_name: "서울특별시 성동구 아차산로 100",
              building_name: "성수역",
            },
            address: {
              address_name: "서울 성동구 성수동2가 300-1",
            },
          },
        ],
      });
    }
    throw new Error(`unexpected fetch: ${url}`);
  }) as typeof fetch;

  const result = await resolvePlaceWithKakaoLocal(
    { query: "Some Unknown Cafe", lat: 37.544582, lng: 127.055988 },
    { apiKey: "test-kakao-key", fetchImpl }
  );

  assert.ok(result);
  assert.equal(result.matchedVia, "kakao_coord2address");
  assert.equal(result.koreanName, "성수역");
  assert.equal(result.roadAddress, "서울특별시 성동구 아차산로 100");
  assert.equal(result.area, "성수동2가 (Seongsu-dong)");
  assert.equal(result.confidence, "medium");
  // Never calls Nominatim when coordinates were already supplied
  assert.ok(!calls.some((u) => u.includes("nominatim.openstreetmap.org")));
});

test("geocodeWithNominatim ignores out-of-Korea results", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    jsonResponse([
      { lat: "48.8566", lon: "2.3522", name: "X", display_name: "Paris" },
      { lat: "37.5", lon: "127.0", name: "Seoul Spot", display_name: "Seoul Spot, Seoul" },
    ])) as typeof fetch;
  try {
    const hit = await geocodeWithNominatim("Seoul Spot", globalThis.fetch);
    assert.ok(hit);
    assert.equal(hit.name, "Seoul Spot");
    assert.equal(hit.lat, 37.5);
    assert.equal(hit.lng, 127.0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
