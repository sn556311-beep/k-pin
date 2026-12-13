import { GoogleGenAI, Type } from "@google/genai";
import type {
  ConfidenceLevel,
  ExploreAreaResponse,
  NearbyRecommendation,
  RecommendationCategory,
} from "@/lib/types";

if (typeof window !== "undefined") {
  throw new Error("lib/gemini.ts must only be imported on the server.");
}

const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

const GENERIC_AREA_TERMS = new Set([
  "대한민국",
  "한국",
  "south korea",
  "korea",
  "republic of korea",
  "unknown",
  "n/a",
]);

function getConfiguredGeminiClient(): { ai: GoogleGenAI; model: string } | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    console.warn(
      "[K-Pin Preview Mode] GEMINI_API_KEY is not set. Serving smart preview fallback response."
    );
    return null;
  }

  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  return {
    ai: new GoogleGenAI({ apiKey }),
    model,
  };
}

function parseStructuredJson<T>(rawText: string | undefined): T {
  if (!rawText) {
    throw new Error("Empty response from Gemini.");
  }
  const stripped = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  return JSON.parse(stripped) as T;
}

export function normalizeStructuredArea(raw: {
  area?: string;
  koreanArea?: string;
  englishArea?: string;
}): {
  area: string;
  koreanArea: string;
  englishArea: string;
} {
  let koreanArea = (raw.koreanArea ?? "")
    .replace(/\([^)]*\)/g, "")
    .trim();
  let englishArea = (raw.englishArea ?? "")
    .replace(/^\(|\)$/g, "")
    .trim();
  const rawCombined = (raw.area ?? "").trim();

  if ((!koreanArea || !englishArea) && rawCombined) {
    const match = rawCombined.match(/^([^(]+?)\s*\(([^)]+)\)\s*$/);
    if (match) {
      if (!koreanArea) koreanArea = match[1].trim();
      if (!englishArea) englishArea = match[2].trim();
    }
  }

  if (GENERIC_AREA_TERMS.has(koreanArea.toLowerCase())) {
    koreanArea = "";
  }
  if (!englishArea || GENERIC_AREA_TERMS.has(englishArea.toLowerCase())) {
    englishArea = "South Korea";
  }

  const area =
    rawCombined ||
    (koreanArea && englishArea !== "South Korea"
      ? `${koreanArea} (${englishArea})`
      : koreanArea
        ? koreanArea
        : "대한민국 (South Korea)");

  return {
    area,
    koreanArea,
    englishArea,
  };
}

interface DemoPlaceEntry {
  patterns: RegExp[];
  koreanName: string;
  englishName: string;
  koreanArea: string;
  englishArea: string;
  searchQuery: string;
  lat?: number;
  lng?: number;
}

const DEMO_PLACES: DemoPlaceEntry[] = [
  {
    patterns: [/on[iy][eo]n/i, /어니언/],
    koreanName: "어니언 성수",
    englishName: "Cafe Onion Seongsu",
    koreanArea: "성수동",
    englishArea: "Seongsu-dong",
    searchQuery: "어니언 성수",
    lat: 37.544582,
    lng: 127.055988,
  },
  {
    patterns: [/meikats?u/i, /maykats?u/i, /메이카츠/],
    koreanName: "메이카츠 강남",
    englishName: "Meikatsu Gangnam",
    koreanArea: "강남역",
    englishArea: "Gangnam",
    searchQuery: "메이카츠 강남",
    lat: 37.49988,
    lng: 127.02819,
  },
  {
    patterns: [/london\s*bag(?:el|le)/i, /bag(?:el|le)\s*anguk/i, /런던베이글/],
    koreanName: "런던베이글뮤지엄 안국",
    englishName: "London Bagel Museum Anguk",
    koreanArea: "안국",
    englishArea: "Anguk",
    searchQuery: "런던베이글뮤지엄 안국",
    lat: 37.579178,
    lng: 126.986167,
  },
  {
    patterns: [/my[eu]o?ngdong\s*(?:kyoja|gyoza)/i, /\bkyoja\b/i, /명동교자/],
    koreanName: "명동교자 본점",
    englishName: "Myeongdong Kyoja Main",
    koreanArea: "명동",
    englishArea: "Myeong-dong",
    searchQuery: "명동교자 본점",
    lat: 37.562527,
    lng: 126.985609,
  },
  {
    patterns: [/[gk]wangjang/i, /bindaetteok/i, /광장시장/],
    koreanName: "광장시장",
    englishName: "Gwangjang Market",
    koreanArea: "종로5가",
    englishArea: "Jongno",
    searchQuery: "광장시장",
    lat: 37.570048,
    lng: 126.999604,
  },
  {
    patterns: [/nudake/i, /누데이크/],
    koreanName: "누데이크 성수",
    englishName: "Nudake Seongsu",
    koreanArea: "성수동",
    englishArea: "Seongsu-dong",
    searchQuery: "누데이크 성수",
  },
  {
    patterns: [/tosokchon/i, /토속촌/],
    koreanName: "토속촌 삼계탕",
    englishName: "Tosokchon Samgyetang",
    koreanArea: "경복궁",
    englishArea: "Gyeongbokgung",
    searchQuery: "토속촌 삼계탕",
  },
  {
    patterns: [/coex|starfield\s*library|별마당|코엑스/i],
    koreanName: "코엑스 별마당 도서관",
    englishName: "Starfield Library COEX",
    koreanArea: "삼성동",
    englishArea: "Samseong-dong",
    searchQuery: "코엑스 별마당 도서관",
  },
];

const NEIGHBORHOOD_HINTS: Array<{
  pattern: RegExp;
  koreanArea: string;
  englishArea: string;
}> = [
  { pattern: /se?ongsu|성수/i, koreanArea: "성수동", englishArea: "Seongsu-dong" },
  { pattern: /samse?ong|coex|삼성동/i, koreanArea: "삼성동", englishArea: "Samseong-dong" },
  { pattern: /gangnam|kangnam|강남/i, koreanArea: "강남역", englishArea: "Gangnam" },
  { pattern: /hongdae|홍대/i, koreanArea: "홍대", englishArea: "Hongdae" },
  { pattern: /my[eu]o?ngdong|명동/i, koreanArea: "명동", englishArea: "Myeong-dong" },
  { pattern: /anguk|안국/i, koreanArea: "안국", englishArea: "Anguk" },
  { pattern: /yeonnam|연남/i, koreanArea: "연남동", englishArea: "Yeonnam-dong" },
  { pattern: /itaewon|이태원/i, koreanArea: "이태원", englishArea: "Itaewon" },
  { pattern: /hannam|한남/i, koreanArea: "한남동", englishArea: "Hannam-dong" },
  { pattern: /ikseon|익선/i, koreanArea: "익선동", englishArea: "Ikseon-dong" },
  { pattern: /apgujeong|압구정/i, koreanArea: "압구정", englishArea: "Apgujeong" },
  { pattern: /insadong|인사동/i, koreanArea: "인사동", englishArea: "Insadong" },
  { pattern: /mapo|마포/i, koreanArea: "마포", englishArea: "Mapo" },
  { pattern: /haeundae|해운대/i, koreanArea: "해운대", englishArea: "Haeundae" },
  { pattern: /jeju|제주/i, koreanArea: "제주", englishArea: "Jeju" },
];

const KEYWORD_TRANSLATIONS: Array<{ pattern: RegExp; ko: string }> = [
  { pattern: /\bcafe\b|\bcoffee\b/gi, ko: "카페" },
  { pattern: /\bbbq\b/gi, ko: "고기집" },
  { pattern: /\bkatsu\b|\btonkatsu\b/gi, ko: "돈카츠" },
  { pattern: /\bbagel\b|\bbagle\b/gi, ko: "베이글" },
  { pattern: /\bbakery\b/gi, ko: "베이커리" },
  { pattern: /\bramen\b/gi, ko: "라멘" },
  { pattern: /\bmarket\b/gi, ko: "시장" },
  { pattern: /\bchicken\b/gi, ko: "치킨" },
];

function toTitleCase(input: string): string {
  return input
    .trim()
    .replace(/\s+/g, " ")
    .split(" ")
    .map((word) =>
      word.length > 0 ? word[0].toUpperCase() + word.slice(1).toLowerCase() : ""
    )
    .join(" ");
}

/**
 * Strips conversational voice-search prefixes, connectors, and polite suffixes
 * so spoken queries like "Take me to Onion in Seongsu" or "Where is Meikatsu Gangnam?"
 * cleanly resolve to the target Korean place and neighborhood.
 */
export function extractCorePlaceQuery(rawInput: string): string {
  let text = rawInput
    .trim()
    .replace(/[?!.,;]+$/g, "")
    .replace(/\s+/g, " ");

  const leadInPatterns = [
    /^(?:hey|hi|hello|okay|ok|um|uh)\s*,?\s+/i,
    /^(?:can you|could you|would you|will you|please)\s+/i,
    /^(?:take me to|bring me to|navigate to|directions to|route to|guide me to|get me to|go to|head to|walk to)\s+(?:the\s+)?/i,
    /^(?:where is|where's|wheres|how do i get to|how to get to|i'm looking for|im looking for|i am looking for|looking for|i want to go to|i wanna go to|i want to visit|let's go to|lets go to|show me|find me|search for|look up|find|search|open)\s+(?:the\s+)?/i,
  ];

  let changed = true;
  while (changed) {
    changed = false;
    for (const pattern of leadInPatterns) {
      const next = text.replace(pattern, "").trim();
      if (next && next !== text) {
        text = next;
        changed = true;
      }
    }
  }

  // Strip trailing polite / map qualifiers
  text = text
    .replace(
      /\s+(?:on naver map|in naver map|on naver|in south korea|in korea|for me|right now|please|thanks|thank you)$/gi,
      ""
    )
    .replace(/[?!.,;]+$/g, "")
    .trim();

  // Normalize conversational location prepositions ("Onion in Seongsu" -> "Onion Seongsu")
  text = text.replace(/\s+\b(?:in|at|near|around|by)\s+/gi, " ").trim();

  return text || rawInput.trim();
}

function buildPreviewFallbackFromText(rawText: string): {
  koreanName: string;
  englishName: string;
  area: string;
  koreanArea: string;
  englishArea: string;
  searchQuery: string;
  lat: number | null;
  lng: number | null;
  confidence: ConfidenceLevel;
  note: string;
} {
  const cleaned = extractCorePlaceQuery(rawText);

  for (const demo of DEMO_PLACES) {
    if (demo.patterns.some((re) => re.test(cleaned))) {
      // Allow neighborhood override if user typed e.g. "Onion Anguk"
      const customArea = NEIGHBORHOOD_HINTS.find((h) => h.pattern.test(cleaned));
      const koreanArea = customArea ? customArea.koreanArea : demo.koreanArea;
      const englishArea = customArea ? customArea.englishArea : demo.englishArea;
      const useCustomBranch =
        customArea && customArea.englishArea !== demo.englishArea;

      const baseKoreanBrand = demo.koreanName.split(" ")[0] || demo.koreanName;
      const baseEnglishBrand = demo.englishName.replace(
        /\s+(Seongsu|Gangnam|Anguk|Main)$/i,
        ""
      );

      const koreanName = useCustomBranch
        ? `${baseKoreanBrand} ${koreanArea}`
        : demo.koreanName;
      const englishName = useCustomBranch
        ? `${baseEnglishBrand} ${englishArea}`
        : demo.englishName;

      return {
        koreanName,
        englishName,
        koreanArea,
        englishArea,
        area: `${koreanArea} (${englishArea})`,
        searchQuery: koreanName,
        lat: useCustomBranch ? null : (demo.lat ?? null),
        lng: useCustomBranch ? null : (demo.lng ?? null),
        confidence: "high",
        note: "Preview result generated locally. Add GEMINI_API_KEY in .env.local for live Gemini resolution.",
      };
    }
  }

  const matchedArea = NEIGHBORHOOD_HINTS.find((h) => h.pattern.test(cleaned));
  const koreanArea = matchedArea?.koreanArea ?? "";
  const englishArea = matchedArea?.englishArea ?? "South Korea";
  const area = koreanArea
    ? `${koreanArea} (${englishArea})`
    : "대한민국 (South Korea)";

  const hasHangul = /[가-힣]/.test(cleaned);
  let searchQuery = cleaned;

  if (!hasHangul) {
    let translated = cleaned;
    for (const item of KEYWORD_TRANSLATIONS) {
      translated = translated.replace(item.pattern, item.ko);
    }
    if (matchedArea) {
      translated = translated.replace(matchedArea.pattern, "").trim();
      searchQuery = `${matchedArea.koreanArea} ${translated}`.trim();
    } else {
      searchQuery = translated.trim();
    }
  }

  const englishName = hasHangul ? cleaned : toTitleCase(cleaned);
  const koreanName = searchQuery || cleaned;

  return {
    koreanName,
    englishName,
    area,
    koreanArea,
    englishArea,
    searchQuery: koreanName,
    lat: null,
    lng: null,
    confidence: matchedArea || hasHangul ? "medium" : "low",
    note: "Preview search constructed locally. Add GEMINI_API_KEY in .env.local for live typo-tolerant Korean translation.",
  };
}

export interface NormalizedMapsPlace {
  koreanName: string;
  englishName: string;
  area: string;
  koreanArea: string;
  englishArea: string;
  searchQuery: string;
  isPreviewMode?: boolean;
  note?: string;
}

export async function normalizeMapsPlaceWithGemini(params: {
  extractedName: string;
  lat: number | null;
  lng: number | null;
}): Promise<NormalizedMapsPlace> {
  const client = getConfiguredGeminiClient();
  if (!client) {
    const preview = buildPreviewFallbackFromText(params.extractedName);
    return {
      koreanName: preview.koreanName,
      englishName: preview.englishName,
      area: preview.area,
      koreanArea: preview.koreanArea,
      englishArea: preview.englishArea,
      searchQuery: preview.searchQuery,
      note: preview.note,
      isPreviewMode: true,
    };
  }

  const { ai, model } = client;

  const coordHint =
    params.lat !== null && params.lng !== null
      ? `Coordinates: ${params.lat}, ${params.lng}`
      : "Coordinates: not available";

  const prompt = `You are a South Korea travel navigation expert helping foreign tourists open Google Maps places in Naver Map.

Clean and normalize the following place extracted from a Google Maps link (tolerate spelling errors, romanized Korean, or noisy address strings):
Raw Place String: "${params.extractedName}"
${coordHint}

Rules:
1. "koreanName": Exact Korean business or landmark name as listed on Naver Map (e.g., "어니언 성수", "메이카츠 강남", "런던베이글뮤지엄 안국"). Strip ratings, postal codes, or marketing fluff, and include branch name in Korean if present or well-known from coordinates.
2. "englishName": Clean, natural English name for foreign tourists (e.g., "Cafe Onion Seongsu", "Meikatsu Gangnam", "London Bagel Museum Anguk").
3. "koreanArea": Concise Korean neighborhood or district name ONLY (no English, no parentheses) suitable for Naver Map local searches like "<koreanArea> 맛집" (e.g., "성수동", "강남역", "안국", "명동", "홍대", "해운대"). If the specific neighborhood cannot be determined, return "".
4. "englishArea": Concise readable English neighborhood or district name ONLY (e.g., "Seongsu-dong", "Gangnam", "Anguk", "Myeong-dong", "Hongdae", "Haeundae"). If uncertain, return "South Korea".
5. "area": Combined display badge formatted in Korean + English parentheses (e.g., "성수동 (Seongsu-dong)", "안국 (Anguk)", "명동 (Myeong-dong)"). If uncertain, use "대한민국 (South Korea)".
6. "searchQuery": Optimal concise Korean search string that finds this exact spot immediately on Naver Map (e.g., "어니언 성수").`;

  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      temperature: 0.1,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          koreanName: { type: Type.STRING },
          englishName: { type: Type.STRING },
          koreanArea: { type: Type.STRING },
          englishArea: { type: Type.STRING },
          area: { type: Type.STRING },
          searchQuery: { type: Type.STRING },
        },
        required: [
          "koreanName",
          "englishName",
          "koreanArea",
          "englishArea",
          "area",
          "searchQuery",
        ],
      },
    },
  });

  const parsed = parseStructuredJson<NormalizedMapsPlace>(response.text);
  const normalizedArea = normalizeStructuredArea(parsed);

  return {
    koreanName: parsed.koreanName?.trim() || params.extractedName,
    englishName: parsed.englishName?.trim() || params.extractedName,
    area: normalizedArea.area,
    koreanArea: normalizedArea.koreanArea,
    englishArea: normalizedArea.englishArea,
    searchQuery:
      parsed.searchQuery?.trim() ||
      parsed.koreanName?.trim() ||
      params.extractedName,
    isPreviewMode: false,
  };
}

export interface GeminiPlaceCandidate {
  foundPlace: boolean;
  koreanName: string;
  englishName: string;
  area: string;
  koreanArea: string;
  englishArea: string;
  searchQuery: string;
  confidence: ConfidenceLevel;
  note: string;
  lat?: number | null;
  lng?: number | null;
  isPreviewMode?: boolean;
}

export async function resolveTextPlaceWithGemini(
  userQuery: string
): Promise<GeminiPlaceCandidate> {
  const client = getConfiguredGeminiClient();
  if (!client) {
    const preview = buildPreviewFallbackFromText(userQuery);
    return {
      foundPlace: true,
      koreanName: preview.koreanName,
      englishName: preview.englishName,
      area: preview.area,
      koreanArea: preview.koreanArea,
      englishArea: preview.englishArea,
      searchQuery: preview.searchQuery,
      confidence: preview.confidence,
      note: preview.note,
      lat: preview.lat,
      lng: preview.lng,
      isPreviewMode: true,
    };
  }

  const { ai, model } = client;

  const prompt = `You are a South Korea local navigation expert helping foreign tourists find spots on Naver Map.

The tourist typed or spoke this query via Voice Search (it may be a full spoken sentence like "Take me to Onion in Seongsu" or "Where is Meikatsu Gangnam", and may contain English spelling typos, phonetic romanization, or partial neighborhood hints):
"${userQuery}"

Examples of conversational voice & typo-tolerant matching you MUST perform:
- "Take me to Onion in Seongsu" or "onien seongsu" -> koreanName: "어니언 성수", englishName: "Cafe Onion Seongsu", koreanArea: "성수동", englishArea: "Seongsu-dong"
- "Where is Meikatsu Gangnam" or "meikatu" -> koreanName: "메이카츠 강남", englishName: "Meikatsu Gangnam", koreanArea: "강남역", englishArea: "Gangnam"
- "How do I get to London Bagel in Anguk" or "london bagle anguk" -> koreanName: "런던베이글뮤지엄 안국", englishName: "London Bagel Museum Anguk", koreanArea: "안국", englishArea: "Anguk"
- "Find Myungdong Gyoza please" -> koreanName: "명동교자 본점", englishName: "Myeongdong Kyoja Main", koreanArea: "명동", englishArea: "Myeong-dong"

Rules:
- Strip spoken conversational filler ("take me to", "where is", "how do i get to", "in", "near", "please") and aggressively correct spelling typos or phonetic romanizations to identify the intended South Korean place, setting "foundPlace" to true.
- Only set "foundPlace" to false if the input is pure meaningless symbols/gibberish or explicitly in another country outside South Korea.
- "koreanName": Exact corrected Korean business or landmark name used on Naver Map.
- "englishName": Clean, properly spelled English name.
- "koreanArea": Concise Korean neighborhood or district name ONLY (e.g., "성수동", "강남역", "홍대", "명동", "안국"). Return "" if unknown.
- "englishArea": Concise English neighborhood or district name ONLY (e.g., "Seongsu-dong", "Gangnam", "Hongdae", "Myeong-dong", "Anguk"). Return "South Korea" if unknown.
- "area": Korean + English district/neighborhood badge (e.g., "성수동 (Seongsu-dong)", or "대한민국 (South Korea)" if unknown).
- "searchQuery": Best concise Korean search query for Naver Map (e.g., "어니언 성수").
- "confidence": "high" if exact branch/place is clear, "medium" if brand is clear across multiple branches, "low" if approximate phonetic guess.
- "note": Optional concise 1-sentence tip in English (no em-dashes, e.g., "Multiple branches exist in Seoul. Check the neighborhood in Naver Map."), or "" if none needed.`;

  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      temperature: 0.1,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          foundPlace: { type: Type.BOOLEAN },
          koreanName: { type: Type.STRING },
          englishName: { type: Type.STRING },
          koreanArea: { type: Type.STRING },
          englishArea: { type: Type.STRING },
          area: { type: Type.STRING },
          searchQuery: { type: Type.STRING },
          confidence: {
            type: Type.STRING,
            enum: ["high", "medium", "low"],
          },
          note: { type: Type.STRING },
        },
        required: [
          "foundPlace",
          "koreanName",
          "englishName",
          "koreanArea",
          "englishArea",
          "area",
          "searchQuery",
          "confidence",
          "note",
        ],
      },
    },
  });

  const parsed = parseStructuredJson<GeminiPlaceCandidate>(response.text);
  const normalizedArea = normalizeStructuredArea(parsed);

  return {
    ...parsed,
    ...normalizedArea,
    isPreviewMode: false,
  };
}

export async function resolveImagePlaceWithGemini(params: {
  base64Data: string;
  mimeType: string;
}): Promise<GeminiPlaceCandidate> {
  const client = getConfiguredGeminiClient();
  if (!client) {
    return {
      foundPlace: true,
      koreanName: "어니언 성수",
      englishName: "Cafe Onion Seongsu",
      koreanArea: "성수동",
      englishArea: "Seongsu-dong",
      area: "성수동 (Seongsu-dong)",
      searchQuery: "어니언 성수",
      confidence: "high",
      note: "Sample screenshot resolution shown in Preview Mode. Add GEMINI_API_KEY in .env.local for live Gemini Vision OCR.",
      lat: 37.544582,
      lng: 127.055988,
      isPreviewMode: true,
    };
  }

  const { ai, model } = client;

  const prompt = `You are a South Korea travel navigation expert helping foreign tourists find Instagram, TikTok, and map screenshot spots on Naver Map.

Examine this screenshot carefully. Look for:
- Instagram / TikTok location pin tags (usually right under the account handle)
- Korean Hangul or English storefront signs, neon signs, menus, cups, or receipts
- Captions, hashtags (e.g., #성수카페, #홍대맛집), @handles of the venue, or Korean street addresses
- Map pins or business cards in the screenshot

Rules:
1. If you can identify a specific place, business, or landmark in South Korea, set "foundPlace" to true.
2. If there is NO identifiable Korean place, shop name, location tag, or address in the image, set "foundPlace" to false and leave name fields empty.
3. "koreanName": Exact Korean business or landmark name as listed on Naver Map (e.g., "어니언 성수").
4. "englishName": Readable English name for tourists (e.g., "Cafe Onion Seongsu").
5. "koreanArea": Concise Korean neighborhood or district name ONLY (e.g., "성수동", "홍대", "명동", "해운대") with no English or parentheses. Return "" if exact neighborhood isn't identifiable.
6. "englishArea": Concise English neighborhood or district name ONLY (e.g., "Seongsu-dong", "Hongdae", "Myeong-dong", "Haeundae"). Return "South Korea" if exact neighborhood isn't identifiable.
7. "area": District/neighborhood in Korean + English (e.g., "성수동 (Seongsu-dong)"). Use "대한민국 (South Korea)" if exact neighborhood isn't visible.
8. "searchQuery": Optimal concise Korean search query for Naver Map (include Korean neighborhood if helpful, e.g., "어니언 성수").
9. "confidence": "high" if exact shop name + neighborhood/tag are clearly visible, "medium" if shop name is visible without branch, "low" if inferred from partial signage or handle.
10. "note": Short, helpful 1-sentence English note explaining what clue was matched or if multiple branches exist (keep under 110 characters, 100% English, no em-dashes).`;

  const response = await ai.models.generateContent({
    model,
    contents: [
      {
        role: "user",
        parts: [
          {
            inlineData: {
              mimeType: params.mimeType,
              data: params.base64Data,
            },
          },
          {
            text: prompt,
          },
        ],
      },
    ],
    config: {
      temperature: 0.1,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          foundPlace: { type: Type.BOOLEAN },
          koreanName: { type: Type.STRING },
          englishName: { type: Type.STRING },
          koreanArea: { type: Type.STRING },
          englishArea: { type: Type.STRING },
          area: { type: Type.STRING },
          searchQuery: { type: Type.STRING },
          confidence: {
            type: Type.STRING,
            enum: ["high", "medium", "low"],
          },
          note: { type: Type.STRING },
        },
        required: [
          "foundPlace",
          "koreanName",
          "englishName",
          "koreanArea",
          "englishArea",
          "area",
          "searchQuery",
          "confidence",
          "note",
        ],
      },
    },
  });

  const parsed = parseStructuredJson<GeminiPlaceCandidate>(response.text);
  const normalizedArea = normalizeStructuredArea(parsed);

  return {
    ...parsed,
    ...normalizedArea,
    isPreviewMode: false,
  };
}

interface RawExploreSpot {
  koreanName: string;
  englishName: string;
  category: RecommendationCategory;
  vibeTag: string;
}

const PREVIEW_EXPLORE_CATALOG: Array<{
  match: RegExp;
  koreanArea: string;
  englishArea: string;
  spots: RawExploreSpot[];
}> = [
  {
    match: /성수|se?ongsu/i,
    koreanArea: "성수동",
    englishArea: "Seongsu-dong",
    spots: [
      {
        koreanName: "대림창고",
        englishName: "Daelim Changgo",
        category: "Cafe",
        vibeTag: "Red-brick warehouse gallery cafe & bakery",
      },
      {
        koreanName: "소문난성수감자탕",
        englishName: "Seongsu Gamjatang",
        category: "Food",
        vibeTag: "Iconic local 24-hour pork spine stew",
      },
      {
        koreanName: "서울숲",
        englishName: "Seoul Forest Park",
        category: "Spot",
        vibeTag: "Expansive urban park & riverside walking paths",
      },
      {
        koreanName: "누데이크 성수",
        englishName: "Nudake Seongsu",
        category: "Cafe",
        vibeTag: "Sculptural pastries & signature matcha peak",
      },
      {
        koreanName: "어니언 성수",
        englishName: "Cafe Onion Seongsu",
        category: "Cafe",
        vibeTag: "Industrial courtyard roastery & pandoro",
      },
    ],
  },
  {
    match: /삼성|강남|코엑스|samse?ong|gangnam|coex/i,
    koreanArea: "강남구",
    englishArea: "Gangnam",
    spots: [
      {
        koreanName: "코엑스 별마당 도서관",
        englishName: "Starfield Library COEX",
        category: "Spot",
        vibeTag: "Soaring two-story open atrium book hall",
      },
      {
        koreanName: "봉은사",
        englishName: "Bongeunsa Temple",
        category: "Spot",
        vibeTag: "Historic hillside Buddhist temple opposite COEX",
      },
      {
        koreanName: "강남 맛집 거리",
        englishName: "Gangnam Food Street",
        category: "Food",
        vibeTag: "Lively Korean BBQ, katsu & late-night dining alleys",
      },
      {
        koreanName: "알베르",
        englishName: "Cafe Alver",
        category: "Cafe",
        vibeTag: "Multi-level courtyard espresso & tiramisu house",
      },
      {
        koreanName: "땀땀",
        englishName: "Tamtam Gangnam",
        category: "Food",
        vibeTag: "Famous rich spicy beef tripe noodle soup",
      },
    ],
  },
  {
    match: /안국|종로|경복궁|북촌|익선|인사|anguk|jongno|bukchon|gyeongbokgung|ikseon|insadong/i,
    koreanArea: "안국",
    englishArea: "Anguk",
    spots: [
      {
        koreanName: "북촌한옥마을",
        englishName: "Bukchon Hanok Village",
        category: "Spot",
        vibeTag: "Historic hilltop lanes of traditional hanok",
      },
      {
        koreanName: "깡통만두",
        englishName: "Kkangtong Mandu",
        category: "Food",
        vibeTag: "Beloved handmade dumplings & noodle soup",
      },
      {
        koreanName: "어니언 안국",
        englishName: "Cafe Onion Anguk",
        category: "Cafe",
        vibeTag: "Open-courtyard hanok bakery & filter coffee",
      },
      {
        koreanName: "창덕궁",
        englishName: "Changdeokgung Palace",
        category: "Spot",
        vibeTag: "UNESCO royal palace grounds & secret garden",
      },
      {
        koreanName: "런던베이글뮤지엄 안국",
        englishName: "London Bagel Museum Anguk",
        category: "Cafe",
        vibeTag: "Brick-oven chewy bagels & scallion cream cheese",
      },
    ],
  },
  {
    match: /홍대|연남|마포|합정|망원|hongdae|yeonnam|mapo|hapjeong|mangwon/i,
    koreanArea: "홍대",
    englishArea: "Hongdae",
    spots: [
      {
        koreanName: "경의선숲길",
        englishName: "Gyeongui Line Forest Park",
        category: "Spot",
        vibeTag: "Yeontral Park greenway & indie street cafés",
      },
      {
        koreanName: "테일러커피 연남",
        englishName: "Tailor Coffee Yeonnam",
        category: "Cafe",
        vibeTag: "Neighborhood roaster famed for cream mocha",
      },
      {
        koreanName: "연남서식당",
        englishName: "Yeonnam Seo Sikdang",
        category: "Food",
        vibeTag: "Standing-only charcoal-grilled marinated beef ribs",
      },
      {
        koreanName: "오브젝트 서교",
        englishName: "Object Seogyo",
        category: "Spot",
        vibeTag: "Multi-floor Korean independent stationery & design store",
      },
    ],
  },
  {
    match: /명동|을지로|남산|my[eu]o?ng-?dong|euljiro/i,
    koreanArea: "명동",
    englishArea: "Myeong-dong",
    spots: [
      {
        koreanName: "명동성당",
        englishName: "Myeongdong Cathedral",
        category: "Spot",
        vibeTag: "Landmark red-brick Gothic cathedral & plaza",
      },
      {
        koreanName: "명동 야시장 거리",
        englishName: "Myeongdong Street Food Alley",
        category: "Food",
        vibeTag: "Evening stalls for hotteok, dumplings & skewers",
      },
      {
        koreanName: "커피한약방",
        englishName: "Coffee Hanyakbang",
        category: "Cafe",
        vibeTag: "Vintage apothecary alley hand-drip coffee bar",
      },
      {
        koreanName: "남산서울타워",
        englishName: "N Seoul Tower",
        category: "Spot",
        vibeTag: "Hilltop cable car & 360-degree city observatory",
      },
    ],
  },
  {
    match: /이태원|한남|itaewon|hannam/i,
    koreanArea: "한남동",
    englishArea: "Hannam-dong",
    spots: [
      {
        koreanName: "리움미술관",
        englishName: "Leeum Museum of Art",
        category: "Spot",
        vibeTag: "World-renowned Korean heritage & modern art museum",
      },
      {
        koreanName: "앤트러사이트 한남",
        englishName: "Anthracite Coffee Hannam",
        category: "Cafe",
        vibeTag: "Minimalist industrial specialty coffee roastery",
      },
      {
        koreanName: "바다식당",
        englishName: "Bada Sikdang",
        category: "Food",
        vibeTag: "Classic Hannam kitchen for rich sausage stew",
      },
      {
        koreanName: "해방촌 신흥시장",
        englishName: "Sinheung Market",
        category: "Spot",
        vibeTag: "Hillside creative market alley with rooftop views",
      },
    ],
  },
  {
    match: /해운대|부산|광안리|haeundae|busan|gwangalli/i,
    koreanArea: "해운대",
    englishArea: "Haeundae",
    spots: [
      {
        koreanName: "해운대 블루라인파크",
        englishName: "Haeundae Blueline Sky Capsule",
        category: "Spot",
        vibeTag: "Scenic coastal Sky Capsule monorail along the sea",
      },
      {
        koreanName: "해운대 암소갈비집",
        englishName: "Haeundae Amso Galbi",
        category: "Food",
        vibeTag: "Iconic charcoal Korean beef ribs & potato noodles",
      },
      {
        koreanName: "모모스커피 마린시티",
        englishName: "Momos Coffee Marine City",
        category: "Cafe",
        vibeTag: "World Barista Champion specialty coffee bar",
      },
      {
        koreanName: "해운대 해수욕장",
        englishName: "Haeundae Beach Walk",
        category: "Spot",
        vibeTag: "Wide white-sand bayfront & sunset boardwalk",
      },
    ],
  },
];

function hydrateRecommendations(
  rawSpots: RawExploreSpot[],
  koreanArea: string,
  englishArea: string,
  excludeKoreanName?: string
): NearbyRecommendation[] {
  const cleanExcluded = (excludeKoreanName ?? "").trim().toLowerCase();
  const displayArea =
    koreanArea && englishArea !== "South Korea"
      ? `${koreanArea} (${englishArea})`
      : koreanArea || "서울 (Seoul)";

  return rawSpots
    .filter((spot) => {
      if (!spot.koreanName?.trim()) return false;
      if (!cleanExcluded) return true;
      const candidate = spot.koreanName.trim().toLowerCase();
      return candidate !== cleanExcluded && !cleanExcluded.includes(candidate);
    })
    .slice(0, 4)
    .map((spot) => {
      const cleanSpotKo = spot.koreanName.trim();
      const searchQuery =
        koreanArea && !cleanSpotKo.startsWith(koreanArea)
          ? `${koreanArea} ${cleanSpotKo}`
          : cleanSpotKo;

      return {
        koreanName: cleanSpotKo,
        englishName: spot.englishName.trim() || cleanSpotKo,
        category:
          spot.category === "Food" ||
          spot.category === "Cafe" ||
          spot.category === "Spot"
            ? spot.category
            : "Spot",
        vibeTag: spot.vibeTag.trim() || "Popular neighborhood highlight",
        koreanArea: koreanArea || "서울",
        englishArea: englishArea || "Seoul",
        area: displayArea,
        searchQuery,
      };
    });
}

function buildPreviewExploreSpots(params: {
  koreanArea: string;
  englishArea: string;
  excludeKoreanName?: string;
  placeEnglishName?: string;
}): ExploreAreaResponse {
  const combinedHint = `${params.koreanArea} ${params.englishArea} ${params.excludeKoreanName ?? ""} ${params.placeEnglishName ?? ""}`;

  const matchedPreset = PREVIEW_EXPLORE_CATALOG.find((preset) =>
    preset.match.test(combinedHint)
  );

  if (matchedPreset) {
    const activeKoArea = params.koreanArea.trim() || matchedPreset.koreanArea;
    const activeEnArea =
      params.englishArea.trim() && params.englishArea.trim() !== "South Korea"
        ? params.englishArea.trim()
        : matchedPreset.englishArea;

    return {
      koreanArea: activeKoArea,
      englishArea: activeEnArea,
      spots: hydrateRecommendations(
        matchedPreset.spots,
        activeKoArea,
        activeEnArea,
        params.excludeKoreanName
      ),
      isPreviewMode: true,
    };
  }

  const fallbackKo = params.koreanArea.trim() || "서울";
  const fallbackEn =
    params.englishArea.trim() && params.englishArea.trim() !== "South Korea"
      ? params.englishArea.trim()
      : "Seoul";

  const dynamicSpots: RawExploreSpot[] = [
    {
      koreanName: `${fallbackKo} 인기 맛집`,
      englishName: `${fallbackEn} Local Dining Alley`,
      category: "Food",
      vibeTag: `Top-rated Korean comfort food & BBQ around ${fallbackEn}`,
    },
    {
      koreanName: `${fallbackKo} 로스터리 카페`,
      englishName: `${fallbackEn} Specialty Roasteries`,
      category: "Cafe",
      vibeTag: `Independent filter-coffee & dessert cafes in ${fallbackEn}`,
    },
    {
      koreanName: `${fallbackKo} 산책 명소`,
      englishName: `${fallbackEn} Walking & Photo Street`,
      category: "Spot",
      vibeTag: `Popular walkable streets, parks & photo corners nearby`,
    },
    {
      koreanName: `${fallbackKo} 베이커리`,
      englishName: `${fallbackEn} Artisan Bakeries`,
      category: "Cafe",
      vibeTag: `Fresh salt bread, pastries & neighborhood bakehouses`,
    },
  ];

  return {
    koreanArea: fallbackKo,
    englishArea: fallbackEn,
    spots: hydrateRecommendations(
      dynamicSpots,
      fallbackKo,
      fallbackEn,
      params.excludeKoreanName
    ),
    isPreviewMode: true,
  };
}

export async function exploreAreaWithGemini(params: {
  koreanArea: string;
  englishArea: string;
  excludeKoreanName?: string;
  placeEnglishName?: string;
}): Promise<ExploreAreaResponse> {
  const client = getConfiguredGeminiClient();
  if (!client) {
    return buildPreviewExploreSpots(params);
  }

  const { ai, model } = client;
  const targetKo = params.koreanArea.trim() || "서울";
  const targetEn =
    params.englishArea.trim() && params.englishArea.trim() !== "South Korea"
      ? params.englishArea.trim()
      : "Seoul";

  const exclusionLine = params.excludeKoreanName
    ? `Do NOT include "${params.excludeKoreanName}" (${params.placeEnglishName ?? ""}) because the traveler is already there.`
    : "";

  const prompt = `You are a South Korea local guide curating nearby stops for a foreign traveler using Naver Map.

Neighborhood: "${targetKo}" (${targetEn})
${exclusionLine}

Recommend exactly 4 real, famous, currently operating places in or right next to "${targetKo}" covering:
- At least 1 authentic local restaurant ("Food")
- At least 1 standout cafe or bakery ("Cafe")
- At least 1 walkable sightseeing, cultural, or photo landmark ("Spot")

Rules:
1. "koreanName": Exact standalone Korean name used on Naver Map (e.g., "대림창고", "소문난성수감자탕", "서울숲", "코엑스 별마당 도서관").
2. "englishName": Clean English name for foreign tourists.
3. "category": Strictly one of "Food", "Cafe", or "Spot".
4. "vibeTag": Concise 1-line English vibe tag (max 52 chars, no em-dashes, no emojis).`;

  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      temperature: 0.2,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          spots: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                koreanName: { type: Type.STRING },
                englishName: { type: Type.STRING },
                category: {
                  type: Type.STRING,
                  enum: ["Food", "Cafe", "Spot"],
                },
                vibeTag: { type: Type.STRING },
              },
              required: ["koreanName", "englishName", "category", "vibeTag"],
            },
          },
        },
        required: ["spots"],
      },
    },
  });

  const parsed = parseStructuredJson<{ spots?: RawExploreSpot[] }>(
    response.text
  );
  const rawSpots = Array.isArray(parsed.spots) ? parsed.spots : [];

  if (rawSpots.length === 0) {
    return buildPreviewExploreSpots(params);
  }

  return {
    koreanArea: targetKo,
    englishArea: targetEn,
    spots: hydrateRecommendations(
      rawSpots,
      targetKo,
      targetEn,
      params.excludeKoreanName
    ),
    isPreviewMode: false,
  };
}
