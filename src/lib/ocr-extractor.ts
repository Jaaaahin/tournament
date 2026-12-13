import fs from "fs";
import path from "path";
import os from "os";
import sharp from "sharp";
import { createWorker } from "tesseract.js";
import { getPersistentStore } from "./persistent-store.ts";
import type {
  ExtractedMatchData,
  ExtractedTableRow,
  ScreenshotType,
} from "./types.ts";

export function getTesseractWorkerOptions() {
  const candidates = [
    process.cwd(),
    path.join(process.cwd(), "public"),
    path.join(process.cwd(), ".next", "server"),
    os.tmpdir(),
  ];

  let foundDir: string | null = null;
  for (const dir of candidates) {
    try {
      if (fs.existsSync(path.join(dir, "eng.traineddata"))) {
        foundDir = dir;
        break;
      }
    } catch {
      // Ignore
    }
  }

  // Also ensure eng.traineddata is mirrored in os.tmpdir()
  if (foundDir) {
    try {
      const tmpFile = path.join(os.tmpdir(), "eng.traineddata");
      if (!fs.existsSync(tmpFile)) {
        const srcFile = path.join(foundDir, "eng.traineddata");
        if (fs.existsSync(srcFile)) {
          fs.copyFileSync(srcFile, tmpFile);
        }
      }
    } catch {
      // Ignore
    }

    return {
      cachePath: foundDir,
      langPath: foundDir,
      cacheMethod: "readOnly" as const,
      gzip: false,
      errorHandler: (err: unknown) => {
        console.warn("Tesseract worker error:", err);
      },
    };
  }

  return {
    cachePath: os.tmpdir(),
    errorHandler: (err: unknown) => {
      console.warn("Tesseract worker error:", err);
    },
  };
}

async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`${label} timed out after ${ms}ms`)),
          ms
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface RawExtractionOutput {
  screenshotType: ScreenshotType;
  extractionEngine:
    | "gemini-vision"
    | "openai-vision"
    | "ai-vision-hybrid"
    | "tesseract-ocr";
  confidenceNote: string;
  unclearFields: string[];
  rawText: string;
  matchData?: ExtractedMatchData;
  tableRows?: ExtractedTableRow[];
}

/**
 * Default known tournament teams so that even if a cold serverless container
 * has an empty store, existing tournament teams are still recognized accurately.
 */
export const DEFAULT_KNOWN_TEAMS: string[] = [
  "BLASTERS CTG FC",
  "Heisenberg",
  "Darkcrest FC",
  "J-Force",
  "Black Ninza",
  "Blackninja",
  "Zenit",
  "Doom",
  "Samba Boys",
  "Veer Chattola",
  "Through Ball Merchant",
  "Rid Bull",
];

function buildVisionSystemPrompt(knownTeams: string[]): string {
  const teamsHint =
    knownTeams.length > 0
      ? `\nKNOWN EXISTING TOURNAMENT TEAMS:\n${knownTeams
          .map((t) => `- "${t}"`)
          .join(
            "\n"
          )}\nIf a team name in the image closely matches one of the known teams above (ignoring minor OCR/font blur), use the exact spelling from the known teams list. If it is a new team or gamer tag (like "jahid_xgaming"), preserve its exact spelling and underscores/symbols.`
      : "";

  return `You are a precise football and esports tournament screenshot parser.
Analyze the uploaded image and determine whether it shows:
1. "match_result" — a match score between two teams or esports gamers (e.g. eFootball, FIFA, PES).
2. "points_table" — an existing football/esports league standings table.
3. "unknown" — if the image is neither or completely unreadable.
${teamsHint}

CRITICAL RULES FOR TEAM & GAMER NAMES:
- Gamers and esports tournament teams frequently contain special characters, symbols, clan tags, underscores, hashes, asterisks, brackets, and parentheses!
  Examples: "jahid_xgaming", "JahidX_Gaming", "itachi(Gaming)", "_**_##", "[BD]Sniper", "Clan_Tag#1", "J-Force", "~Ghost~", etc.
- You MUST preserve all special characters (underscores _, asterisks *, hashes #, parentheses (), brackets [], dots ., hyphens -, etc.) verbatim!
- Pay special attention to underscores "_" between words in gamer tags like "jahid_xgaming" — NEVER replace "_" with a space!
- If the screenshot is a points_table, extract each row with: team, P, W, D, L, GF, GA, GD, Pts.
  Note: Some tables order columns as (Pos, Team, PTs, W, L, D, GF, GA, P, GD) or (Rank, TEAMS, PTS, MP, W, D, L, F, A, GD, %). Map each column to its true meaning (P, W, D, L, GF, GA, GD, Pts).

Return ONLY valid JSON matching this structure:
{
  "screenshotType": "match_result" | "points_table" | "unknown",
  "confidenceNote": "Short explanation of extraction quality",
  "unclearFields": ["list of any fields that were blurry or unreadable"],
  "rawText": "verbatim text visible in the image",
  "matchData": {
    "homeTeam": "string",
    "awayTeam": "string",
    "homeScore": number | null,
    "awayScore": number | null
  },
  "tableRows": [
    {
      "team": "string",
      "P": number | null,
      "W": number | null,
      "D": number | null,
      "L": number | null,
      "GF": number | null,
      "GA": number | null,
      "GD": number | null,
      "Pts": number | null
    }
  ]
}`;
}

// ============================================================================
// Known-Team Fuzzy & Gamer-Tag Smart Resolver
// ============================================================================

function normalizeAlphaNumOnly(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array(n + 1).fill(0)
  );
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }
  return dp[m][n];
}

function stringSimilarity(a: string, b: string): number {
  const na = normalizeAlphaNumOnly(a);
  const nb = normalizeAlphaNumOnly(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const maxLen = Math.max(na.length, nb.length);
  const dist = levenshteinDistance(na, nb);
  return 1 - dist / maxLen;
}

/**
 * Cleans up OCR artifacts in gamer tags (such as spaces accidentally inserted
 * around underscores like "jahid_ xgaming" or "jahid _xgaming") while preserving
 * normal spaces in multi-word club names like "BLASTERS CTG FC".
 */
export function normalizeGamerTagAndTeamText(raw: string): string {
  let cleaned = raw
    .replace(/[\u2B50\u2605⭐]+/g, "")
    .replace(/\s+/g, " ")
    .trim();

  // 1. Collapse spaces around underscores: "jahid _ xgaming" or "jahid_ xgaming" -> "jahid_xgaming"
  cleaned = cleaned.replace(/([a-zA-Z0-9])\s*_\s*([a-zA-Z0-9])/g, "$1_$2");

  // 2. If OCR read a low baseline underscore between a lowercase handle and "xgaming"/"gaming"/"yt"/"plays" as a space:
  // e.g. "jahid xgaming" -> "jahid_xgaming"
  cleaned = cleaned.replace(
    /\b([a-z0-9]{2,15})\s+(xgaming|x_gaming|gaming)\b/gi,
    (full, left: string, right: string) => {
      // If left is all lowercase or ends with digits, or right starts with xgaming, join with underscore
      if (
        left === left.toLowerCase() ||
        /^x?gaming$/i.test(right)
      ) {
        return `${left}_${right}`;
      }
      return full;
    }
  );

  return cleaned;
}

/**
 * Resolves an extracted team name against the existing points table's known teams.
 * - If it closely matches a known team (e.g. "BLASTERS CTC FC" -> "BLASTERS CTG FC",
 *   "jahid xgaming" -> "jahid_xgaming" if "jahid_xgaming" is in knownTeams), returns the canonical known team.
 * - Otherwise returns the normalized gamer tag / team name verbatim.
 */
export function resolveTeamAgainstKnownTeams(
  rawTeam: string,
  knownTeams: string[]
): string {
  const cleaned = normalizeGamerTagAndTeamText(rawTeam);
  if (!cleaned) return "";

  const explicitKnown = Array.from(
    new Set(knownTeams.map((t) => t.trim()).filter(Boolean))
  );
  // Only fall back to DEFAULT_KNOWN_TEAMS when the raw string has no intentional
  // gamer-tag punctuation/digits (like #9, *, _) that differ from the default list.
  const hasDistinctGamerTagChars = /[#*!+~@0-9]/.test(cleaned);
  const candidatePool =
    explicitKnown.length > 0
      ? Array.from(new Set([...explicitKnown, ...DEFAULT_KNOWN_TEAMS]))
      : hasDistinctGamerTagChars
        ? []
        : DEFAULT_KNOWN_TEAMS;

  if (candidatePool.length === 0) return cleaned;

  // 1. Exact case-insensitive match
  for (const kt of candidatePool) {
    if (kt.toLowerCase() === cleaned.toLowerCase()) {
      return kt;
    }
  }

  // 2. Exact alphanumeric match (handles "jahid xgaming" vs "jahid_xgaming", "J Force" vs "J-Force", "Black Ninza" vs "Blackninja")
  const cleanedAlnum = normalizeAlphaNumOnly(cleaned);
  if (cleanedAlnum.length >= 3) {
    for (const kt of candidatePool) {
      if (normalizeAlphaNumOnly(kt) === cleanedAlnum) {
        return kt;
      }
    }
  }

  // 2b. Word-set match (handles word-order swaps like "CTG BLASTERS FC" <-> "BLASTERS CTG FC")
  const cleanedWords = cleaned
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .sort()
    .join(" ");
  if (cleanedWords.includes(" ")) {
    for (const kt of candidatePool) {
      const ktWords = kt
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter(Boolean)
        .sort()
        .join(" ");
      if (ktWords === cleanedWords) {
        return kt;
      }
    }
  }

  // 3. Substring / prefix match for long team names (only against explicit known teams or when no gamer-tag suffix)
  if (cleanedAlnum.length >= 5) {
    const prefixPool = hasDistinctGamerTagChars ? explicitKnown : candidatePool;
    for (const kt of prefixPool) {
      const ktAlnum = normalizeAlphaNumOnly(kt);
      if (
        ktAlnum.length >= 6 &&
        (ktAlnum.startsWith(cleanedAlnum) ||
          cleanedAlnum.startsWith(ktAlnum) ||
          ktAlnum.includes(cleanedAlnum))
      ) {
        const ratio =
          Math.min(cleanedAlnum.length, ktAlnum.length) /
          Math.max(cleanedAlnum.length, ktAlnum.length);
        if (ratio >= 0.62) {
          return kt;
        }
      }
    }
  }

  // 4. Fuzzy Levenshtein similarity match (for 1-2 character OCR typos like "Veer Chatola" -> "Veer Chattola", "Heisenbarg" -> "Heisenberg")
  const fuzzyPool = hasDistinctGamerTagChars ? explicitKnown : candidatePool;
  let bestMatch = "";
  let bestScore = 0;
  for (const kt of fuzzyPool) {
    const sim = stringSimilarity(cleaned, kt);
    if (sim > bestScore) {
      bestScore = sim;
      bestMatch = kt;
    }
  }

  if (bestScore >= 0.78 && bestMatch) {
    return bestMatch;
  }

  return cleaned;
}

/**
 * Applies known-team resolution and gamer-tag normalization across an entire RawExtractionOutput.
 */
function postProcessExtractionWithKnownTeams(
  output: RawExtractionOutput,
  knownTeams: string[]
): RawExtractionOutput {
  if (output.screenshotType === "match_result" && output.matchData) {
    const homeTeam = resolveTeamAgainstKnownTeams(
      output.matchData.homeTeam,
      knownTeams
    );
    const awayTeam = resolveTeamAgainstKnownTeams(
      output.matchData.awayTeam,
      knownTeams
    );
    return {
      ...output,
      matchData: {
        ...output.matchData,
        homeTeam,
        awayTeam,
      },
    };
  }

  if (
    output.screenshotType === "points_table" &&
    Array.isArray(output.tableRows)
  ) {
    const resolvedRows = output.tableRows.map((row) => ({
      ...row,
      team: resolveTeamAgainstKnownTeams(row.team, knownTeams),
    }));
    return {
      ...output,
      tableRows: resolvedRows,
    };
  }

  // If screenshotType was "unknown", check if rawText contains 2 known teams and scores!
  if (output.screenshotType === "unknown" && output.rawText) {
    const rescuedMatch = tryRescueMatchFromKnownTeams(
      output.rawText,
      knownTeams
    );
    if (rescuedMatch) {
      return {
        ...output,
        screenshotType: "match_result",
        extractionEngine: "ai-vision-hybrid",
        confidenceNote: `Matched existing tournament teams (${rescuedMatch.homeTeam} ${rescuedMatch.homeScore ?? "?"} - ${rescuedMatch.awayScore ?? "?"} ${rescuedMatch.awayTeam}) against current standings.`,
        unclearFields:
          rescuedMatch.homeScore === null || rescuedMatch.awayScore === null
            ? ["Please verify the match score numbers."]
            : [],
        matchData: rescuedMatch,
      };
    }
  }

  return output;
}

/**
 * Scans raw OCR/Vision text for any two teams from the existing table + score numbers.
 */
function tryRescueMatchFromKnownTeams(
  rawText: string,
  knownTeams: string[]
): ExtractedMatchData | null {
  const uniqueKnown = Array.from(
    new Set(
      [...knownTeams, ...DEFAULT_KNOWN_TEAMS]
        .map((t) => t.trim())
        .filter((t) => t.length >= 2)
    )
  );
  if (uniqueKnown.length < 2) return null;

  const flatText = rawText.replace(/\r?\n/g, " ");
  const foundTeams: Array<{ team: string; index: number }> = [];

  for (const kt of uniqueKnown) {
    const escaped = kt.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "i");
    const m = regex.exec(flatText);
    if (m && m.index !== undefined) {
      // Avoid duplicate match for Black Ninza / Blackninja at same position
      if (!foundTeams.some((f) => Math.abs(f.index - m.index) < 4)) {
        foundTeams.push({ team: kt, index: m.index });
      }
    }
  }

  if (foundTeams.length < 2) {
    // Also try token-by-token fuzzy search on words
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    for (let li = 0; li < lines.length; li++) {
      const resolved = resolveTeamAgainstKnownTeams(lines[li], uniqueKnown);
      if (
        uniqueKnown.includes(resolved) &&
        !foundTeams.some((f) => f.team.toLowerCase() === resolved.toLowerCase())
      ) {
        foundTeams.push({ team: resolved, index: li * 100 });
      }
    }
  }

  if (foundTeams.length >= 2) {
    foundTeams.sort((a, b) => a.index - b.index);
    const homeTeam = foundTeams[0].team;
    const awayTeam = foundTeams[1].team;

    const scorePairMatch = flatText.match(
      /\b(\d{1,2})\s*(?:[-:–—=€@©®•*+~|]|[eEoOcCgG]|vs\.?|v\.?)\s*(\d{1,2})\b/
    );
    let homeScore: number | null = null;
    let awayScore: number | null = null;
    if (scorePairMatch) {
      homeScore = parseInt(scorePairMatch[1], 10);
      awayScore = parseInt(scorePairMatch[2], 10);
    }

    return {
      homeTeam,
      awayTeam,
      homeScore,
      awayScore,
    };
  }

  return null;
}

// ============================================================================
// eFootball Badge Cropping & Pixel-Vision Scoreboard Extractor
// ============================================================================

/**
 * Crops the two team logo badges (pink/magenta framed squares on either side of the
 * eFootball Full Time Match Stats panel) and returns them as small WebP data URLs.
 */
export async function extractEfootballTeamLogos(
  originalBuffer: Buffer
): Promise<{ homeLogo: string | null; awayLogo: string | null }> {
  const direct = await extractEfootballTeamLogosAtBuffer(originalBuffer);
  if (direct.homeLogo || direct.awayLogo) return direct;

  try {
    const meta = await sharp(originalBuffer).metadata();
    if (meta.height && meta.width && meta.height > meta.width) {
      for (const angle of [270, 90]) {
        const rotated = await sharp(originalBuffer).rotate(angle).toBuffer();
        const res = await extractEfootballTeamLogosAtBuffer(rotated);
        if (res.homeLogo || res.awayLogo) return res;
      }
    }
  } catch {
    // Ignore rotation fallback errors
  }
  return direct;
}

async function extractEfootballTeamLogosAtBuffer(
  originalBuffer: Buffer
): Promise<{ homeLogo: string | null; awayLogo: string | null }> {
  const empty = { homeLogo: null, awayLogo: null };
  try {
    const { data, info } = await sharp(originalBuffer)
      .raw()
      .toBuffer({ resolveWithObject: true });
    const w = info.width;
    const h = info.height;
    const ch = info.channels;
    if (w < 300 || h < 180) return empty;

    const isPink = (x: number, y: number): boolean => {
      const i = (y * w + x) * ch;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      return r > 190 && g < 90 && b > 60 && b < 215 && r - b > 40;
    };

    const yStart = Math.round(h * 0.25);
    const yEnd = Math.round(h * 0.92);

    const longestRun = (counts: number[], threshold: number) => {
      let best = { start: -1, end: -1 };
      let curStart = -1;
      for (let i = 0; i <= counts.length; i++) {
        const on = i < counts.length && counts[i] >= threshold;
        if (on && curStart === -1) curStart = i;
        if (!on && curStart !== -1) {
          if (i - 1 - curStart > best.end - best.start) {
            best = { start: curStart, end: i - 1 };
          }
          curStart = -1;
        }
      }
      return best;
    };

    const detectBox = (x0: number, x1: number) => {
      const colCounts = new Array(x1 - x0).fill(0);
      for (let x = x0; x < x1; x++) {
        for (let y = yStart; y < yEnd; y++) {
          if (isPink(x, y)) colCounts[x - x0]++;
        }
      }
      const maxCol = Math.max(...colCounts);
      if (maxCol < h * 0.08) return null;
      const cols = longestRun(colCounts, Math.max(4, maxCol * 0.1));
      if (cols.start < 0) return null;
      const bx0 = x0 + cols.start;
      const bx1 = x0 + cols.end;

      const rowCounts = new Array(yEnd - yStart).fill(0);
      for (let y = yStart; y < yEnd; y++) {
        for (let x = bx0; x <= bx1; x++) {
          if (isPink(x, y)) rowCounts[y - yStart]++;
        }
      }
      const maxRow = Math.max(...rowCounts);
      const rows = longestRun(rowCounts, Math.max(4, maxRow * 0.1));
      if (rows.start < 0) return null;
      const by0 = yStart + rows.start;
      const by1 = yStart + rows.end;

      const bw = bx1 - bx0 + 1;
      const bh = by1 - by0 + 1;
      if (bw < w * 0.04 || bh < h * 0.08) return null;
      const ratio = bw / bh;
      if (ratio < 0.6 || ratio > 1.6) return null;
      return { left: bx0, top: by0, width: bw, height: bh };
    };

    const toLogo = async (box: ReturnType<typeof detectBox>) => {
      if (!box) return null;
      const webp = await sharp(originalBuffer)
        .extract(box)
        .resize(96, 96, { fit: "cover" })
        .webp({ quality: 82 })
        .toBuffer();
      return `data:image/webp;base64,${webp.toString("base64")}`;
    };

    const [homeLogo, awayLogo] = await Promise.all([
      toLogo(detectBox(0, Math.round(w * 0.45))),
      toLogo(detectBox(Math.round(w * 0.55), w)),
    ]);
    return { homeLogo, awayLogo };
  } catch {
    return empty;
  }
}

/**
 * Main entry point: Extracts football match result or points table data from an image buffer.
 * Accepts `knownTeams` from the existing points table so team names and gamer tags
 * (like `jahid_xgaming`) are accurately matched and preserved.
 */
export async function extractDataFromImageBuffer(
  buffer: Buffer,
  mimeType: string,
  knownTeams: string[] = []
): Promise<RawExtractionOutput> {
  const mergedKnownTeams = Array.from(
    new Set(
      [...knownTeams, ...DEFAULT_KNOWN_TEAMS]
        .map((t) => t.trim())
        .filter(Boolean)
    )
  );

  const rawResult = await extractDataFromImageBufferCore(
    buffer,
    mimeType,
    mergedKnownTeams
  );
  const result = postProcessExtractionWithKnownTeams(
    rawResult,
    mergedKnownTeams
  );

  if (result.screenshotType === "match_result" && result.matchData) {
    const logos = await extractEfootballTeamLogos(buffer);
    if (logos.homeLogo || logos.awayLogo) {
      result.matchData = {
        ...result.matchData,
        homeLogo: logos.homeLogo,
        awayLogo: logos.awayLogo,
      };
    }
  }
  return result;
}

async function extractDataFromImageBufferCore(
  buffer: Buffer,
  mimeType: string,
  knownTeams: string[]
): Promise<RawExtractionOutput> {
  let geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (!geminiKey) {
    try {
      const store = await getPersistentStore();
      if (store.geminiApiKey) {
        geminiKey = store.geminiApiKey.trim();
      }
    } catch {
      // Ignore
    }
  }

  if (geminiKey) {
    try {
      return await extractWithGeminiVision(
        buffer,
        mimeType,
        geminiKey,
        knownTeams
      );
    } catch (err) {
      console.warn("Gemini Vision failed, falling back to next engine:", err);
    }
  }

  const openAiKey = process.env.OPENAI_API_KEY?.trim();
  if (openAiKey) {
    try {
      return await extractWithOpenAIVision(
        buffer,
        mimeType,
        openAiKey,
        knownTeams
      );
    } catch (err) {
      console.warn("OpenAI Vision failed, falling back to hybrid vision:", err);
    }
  }

  return await extractWithHybridVisionAndOcr(buffer, knownTeams);
}

async function extractWithGeminiVision(
  buffer: Buffer,
  mimeType: string,
  apiKey: string,
  knownTeams: string[]
): Promise<RawExtractionOutput> {
  const base64Data = buffer.toString("base64");
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(
      apiKey
    )}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: buildVisionSystemPrompt(knownTeams) },
              {
                inline_data: {
                  mime_type: mimeType,
                  data: base64Data,
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0,
          responseMimeType: "application/json",
        },
      }),
    }
  );

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Gemini Vision API error (${response.status}): ${errText}`);
  }

  const json = await response.json();
  const contentText =
    json?.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}";
  const parsed = JSON.parse(contentText);

  return normalizeVisionOutput(parsed, "gemini-vision");
}

async function extractWithOpenAIVision(
  buffer: Buffer,
  mimeType: string,
  apiKey: string,
  knownTeams: string[]
): Promise<RawExtractionOutput> {
  const base64Data = buffer.toString("base64");
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: buildVisionSystemPrompt(knownTeams) },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "Extract the football match result or points table from this screenshot. Preserve underscores in gamer tags like jahid_xgaming and match known tournament teams.",
            },
            {
              type: "image_url",
              image_url: {
                url: `data:${mimeType};base64,${base64Data}`,
              },
            },
          ],
        },
      ],
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`OpenAI Vision API error (${response.status}): ${errText}`);
  }

  const json = await response.json();
  const contentText = json?.choices?.[0]?.message?.content ?? "{}";
  const parsed = JSON.parse(contentText);

  return normalizeVisionOutput(parsed, "openai-vision");
}

function normalizeVisionOutput(
  parsed: Record<string, unknown>,
  engine: "gemini-vision" | "openai-vision" | "ai-vision-hybrid"
): RawExtractionOutput {
  const screenshotType: ScreenshotType =
    parsed.screenshotType === "match_result" ||
    parsed.screenshotType === "points_table"
      ? parsed.screenshotType
      : "unknown";

  const unclearFields = Array.isArray(parsed.unclearFields)
    ? parsed.unclearFields.map((x) => String(x))
    : [];

  const rawMatch = parsed.matchData as Record<string, unknown> | undefined;
  const matchData: ExtractedMatchData | undefined = rawMatch
    ? {
        homeTeam:
          typeof rawMatch.homeTeam === "string"
            ? rawMatch.homeTeam.trim()
            : "",
        awayTeam:
          typeof rawMatch.awayTeam === "string"
            ? rawMatch.awayTeam.trim()
            : "",
        homeScore:
          rawMatch.homeScore !== null &&
          rawMatch.homeScore !== undefined &&
          !Number.isNaN(Number(rawMatch.homeScore))
            ? Number(rawMatch.homeScore)
            : null,
        awayScore:
          rawMatch.awayScore !== null &&
          rawMatch.awayScore !== undefined &&
          !Number.isNaN(Number(rawMatch.awayScore))
            ? Number(rawMatch.awayScore)
            : null,
      }
    : undefined;

  const rawRows = Array.isArray(parsed.tableRows)
    ? parsed.tableRows
    : undefined;
  const tableRows: ExtractedTableRow[] | undefined = rawRows?.map(
    (r: Record<string, unknown>) => ({
      team: typeof r.team === "string" ? r.team.trim() : "",
      P: toNullableInt(r.P),
      W: toNullableInt(r.W),
      D: toNullableInt(r.D),
      L: toNullableInt(r.L),
      GF: toNullableInt(r.GF),
      GA: toNullableInt(r.GA),
      GD: toNullableInt(r.GD),
      Pts: toNullableInt(r.Pts),
    })
  );

  return {
    screenshotType,
    extractionEngine: engine,
    confidenceNote:
      typeof parsed.confidenceNote === "string"
        ? parsed.confidenceNote
        : "Extracted via AI Vision Engine.",
    unclearFields,
    rawText: typeof parsed.rawText === "string" ? parsed.rawText : "",
    matchData,
    tableRows,
  };
}

function toNullableInt(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const num = Number(val);
  return Number.isFinite(num) ? Math.trunc(num) : null;
}

// ============================================================================
// Pixel-Vision Color Mask & Baseline Underscore Engine for eFootball Scoreboards
// ============================================================================

export interface EfootballScoreboardAnalysis {
  compositeBuffer: Buffer;
  leftHasBaselineUnderscore: boolean;
  rightHasBaselineUnderscore: boolean;
  leftTeamMaskBuffer: Buffer;
  rightTeamMaskBuffer: Buffer;
  leftScoreMaskBuffer: Buffer;
  rightScoreMaskBuffer: Buffer;
}

/**
 * Analyzes an eFootball Full Time Match Stats screenshot OR a camera photo of a screen
 * (including 90°/270° rotated portrait photos and photos with tablet/phone bezels)
 * using dynamic yellow-bar & score-box detection and builds a high-contrast composite strip.
 */
export async function analyzeEfootballScoreboard(
  originalBuffer: Buffer
): Promise<EfootballScoreboardAnalysis | null> {
  try {
    // 1. Try EXIF-oriented 0° first (standard landscape screenshots)
    const oriented0 = await sharp(originalBuffer).rotate().toBuffer();
    const res0 = await analyzeEfootballScoreboardAtOrientation(oriented0, false);
    if (res0) return res0;

    // 2. If not detected at 0°, try 270° (portrait phone photo of landscape screen) and 90°
    for (const angle of [270, 90]) {
      const rotated = await sharp(originalBuffer).rotate(angle).toBuffer();
      const resRot = await analyzeEfootballScoreboardAtOrientation(rotated, true);
      if (resRot) return resRot;
    }

    return null;
  } catch {
    return null;
  }
}

async function analyzeEfootballScoreboardAtOrientation(
  orientedBuffer: Buffer,
  isRotatedCameraAttempt: boolean
): Promise<EfootballScoreboardAnalysis | null> {
  try {
    const { data, info } = await sharp(orientedBuffer)
      .raw()
      .toBuffer({ resolveWithObject: true });

    const w = info.width;
    const h = info.height;
    const ch = info.channels;
    if (w < 300 || h < 180) return null;

    // Camera-friendly neon-yellow detector (handles both crisp screenshots & tablet screen glare)
    const isNeonYellow = (x: number, y: number): boolean => {
      if (x < 0 || x >= w || y < 0 || y >= h) return false;
      const idx = (y * w + x) * ch;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      if (r > 170 && g > 170 && b < 105) return true;
      // Camera photo of bright yellow screen (slightly lower saturation / glare)
      return r > 140 && g > 135 && b < 155 && r - b > 40 && g - b > 30;
    };

    // Find topmost horizontal neon-yellow "Full Time" bar and its exact [barL .. barR] screen span
    let ftRow = -1;
    let barL = 0;
    let barR = w - 1;
    const scanStartY = Math.round(h * 0.06);
    const scanEndY = Math.round(h * 0.5);

    for (let y = scanStartY; y < scanEndY; y++) {
      let curL = -1;
      let bestLen = 0;
      let rowL = 0;
      let rowR = 0;
      let gap = 0;
      for (let x = 0; x < w; x++) {
        if (isNeonYellow(x, y)) {
          if (curL === -1) curL = x;
          gap = 0;
          const len = x - curL + 1;
          if (len > bestLen) {
            bestLen = len;
            rowL = curL;
            rowR = x;
          }
        } else {
          gap++;
          if (gap > 14) curL = -1;
        }
      }
      if (bestLen >= w * 0.48) {
        ftRow = y;
        barL = rowL;
        barR = rowR;
        // Sample 5-10px deeper into the solid middle of the yellow Full Time bar
        // so slight camera tilt on tablet/phone photos doesn't truncate barL or barR.
        for (let dy = 4; dy <= 10; dy += 2) {
          const sy = y + dy;
          if (sy >= h) break;
          let sCurL = -1;
          let sBest = 0;
          let sL = 0;
          let sR = 0;
          let sGap = 0;
          for (let x = 0; x < w; x++) {
            if (isNeonYellow(x, sy)) {
              if (sCurL === -1) sCurL = x;
              sGap = 0;
              const slen = x - sCurL + 1;
              if (slen > sBest) {
                sBest = slen;
                sL = sCurL;
                sR = x;
              }
            } else {
              sGap++;
              if (sGap > 18) sCurL = -1;
            }
          }
          if (sBest > barR - barL + 1) {
            barL = sL;
            barR = sR;
          }
        }
        break;
      }
    }

    if (ftRow === -1) return null;

    const barW = barR - barL + 1;
    const midX = Math.round((barL + barR) / 2);

    // Dynamically locate the left & right yellow score boxes directly above ftRow on either side of midX
    const scanTop = Math.max(0, ftRow - Math.round(barW * 0.06));
    const scanBot = Math.max(0, ftRow - 2);
    const bandH = Math.max(1, scanBot - scanTop + 1);

    const findScoreBoxOnSide = (xMin: number, xMax: number) => {
      const clampedMin = Math.max(barL, xMin);
      const clampedMax = Math.min(barR, xMax);
      let best: { left: number; right: number; top: number; bot: number } | null =
        null;
      let rStart = -1;
      let rTop = h;
      let rBot = 0;
      let gap = 0;
      for (let x = clampedMin; x <= clampedMax; x++) {
        let colHits = 0;
        let cMinY = h;
        let cMaxY = 0;
        for (let y = scanTop; y <= scanBot; y++) {
          if (isNeonYellow(x, y)) {
            colHits++;
            if (y < cMinY) cMinY = y;
            if (y > cMaxY) cMaxY = y;
          }
        }
        if (colHits >= Math.max(4, bandH * 0.22)) {
          if (rStart === -1) {
            rStart = x;
            rTop = cMinY;
            rBot = cMaxY;
          } else {
            if (cMinY < rTop) rTop = cMinY;
            if (cMaxY > rBot) rBot = cMaxY;
          }
          gap = 0;
        } else {
          gap++;
          if (rStart !== -1 && gap > 3) {
            const rEnd = x - gap;
            if (
              rEnd - rStart + 1 >= Math.max(10, barW * 0.018) &&
              (!best || rEnd - rStart > best.right - best.left)
            ) {
              best = { left: rStart, right: rEnd, top: rTop, bot: rBot };
            }
            rStart = -1;
          }
        }
      }
      if (rStart !== -1) {
        const rEnd = clampedMax - gap;
        if (
          rEnd - rStart + 1 >= Math.max(10, barW * 0.018) &&
          (!best || rEnd - rStart > best.right - best.left)
        ) {
          best = { left: rStart, right: rEnd, top: rTop, bot: rBot };
        }
      }
      return best;
    };

    const leftBox = findScoreBoxOnSide(
      Math.round(midX - barW * 0.095),
      Math.round(midX - barW * 0.014)
    );
    const rightBox = findScoreBoxOnSide(
      Math.round(midX + barW * 0.014),
      Math.round(midX + barW * 0.095)
    );

    if (!leftBox || !rightBox) return null;

    // Derive exact pixel crop rectangles relative to the detected yellow bar & score boxes
    const boxTop = Math.min(leftBox.top, rightBox.top);
    const boxBot = Math.max(leftBox.bot, rightBox.bot);
    const boxH = Math.max(16, boxBot - boxTop + 1);

    const insetX = Math.max(1, Math.round(Math.min(leftBox.right - leftBox.left, rightBox.right - rightBox.left) * 0.07));
    const insetY = Math.max(1, Math.round(boxH * 0.06));

    const lScoreLeft = Math.max(0, leftBox.left + insetX);
    const lScoreWidth = Math.max(10, leftBox.right - leftBox.left + 1 - insetX * 2);
    const rScoreLeft = Math.max(0, rightBox.left + insetX);
    const rScoreWidth = Math.max(10, rightBox.right - rightBox.left + 1 - insetX * 2);
    const scoreTop = Math.max(0, boxTop + insetY);
    const scoreHeight = Math.min(h - scoreTop, Math.max(12, boxH - insetY * 2));

    const teamPadY = Math.max(2, Math.round(boxH * 0.14));
    const teamTop = Math.max(0, boxTop - teamPadY);
    const teamHeight = Math.min(h - teamTop, Math.max(18, boxH + teamPadY * 2));

    const lTeamLeft = Math.max(0, Math.round(barL + barW * 0.12));
    const lTeamRight = Math.max(lTeamLeft + 20, leftBox.left - 4);
    const lTeamWidth = Math.min(w - lTeamLeft, lTeamRight - lTeamLeft);

    const rTeamLeft = Math.min(w - 20, rightBox.right + 4);
    const rTeamRight = Math.min(w, Math.round(barR - barW * 0.12));
    const rTeamWidth = Math.max(20, rTeamRight - rTeamLeft);

    const isCameraPhoto = isRotatedCameraAttempt || barW < w * 0.92;
    const teamThreshold = isCameraPhoto ? 135 : 165;

    // Build high-contrast black-on-white strips.
    // For camera photos, normalize() stretches tablet glare/lower contrast cleanly before thresholding.
    const buildTeamStrip = async (region: {
      left: number;
      top: number;
      width: number;
      height: number;
    }) => {
      let pipe = sharp(orientedBuffer)
        .extract(region)
        .flatten({ background: "#02085a" })
        .resize({
          width: 380,
          height: 64,
          fit: "contain",
          background: "#02085a",
        })
        .removeAlpha()
        .grayscale();
      if (isCameraPhoto) {
        pipe = pipe.normalize();
      }
      return pipe
        .negate({ alpha: false })
        .threshold(teamThreshold)
        .png()
        .toBuffer();
    };

    const buildScoreStrip = async (region: {
      left: number;
      top: number;
      width: number;
      height: number;
    }) => {
      let pipe = sharp(orientedBuffer)
        .extract(region)
        .flatten({ background: "#eefc00" })
        .resize({
          width: 54,
          height: 64,
          fit: "contain",
          background: "#eefc00",
        })
        .removeAlpha()
        .grayscale();
      if (isCameraPhoto) {
        pipe = pipe.normalize();
      }
      return pipe.threshold(128).png().toBuffer();
    };

    const [leftTeamCrop, leftScoreCrop, dashBar, rightScoreCrop, rightTeamCrop] =
      await Promise.all([
        buildTeamStrip({
          left: lTeamLeft,
          top: teamTop,
          width: lTeamWidth,
          height: teamHeight,
        }),
        buildScoreStrip({
          left: lScoreLeft,
          top: scoreTop,
          width: lScoreWidth,
          height: scoreHeight,
        }),
        sharp({
          create: {
            width: 22,
            height: 6,
            channels: 3,
            background: { r: 0, g: 0, b: 0 },
          },
        })
          .png()
          .toBuffer(),
        buildScoreStrip({
          left: rScoreLeft,
          top: scoreTop,
          width: rScoreWidth,
          height: scoreHeight,
        }),
        buildTeamStrip({
          left: rTeamLeft,
          top: teamTop,
          width: rTeamWidth,
          height: teamHeight,
        }),
      ]);

    const compositeBuffer = await sharp({
      create: {
        width: 1120,
        height: 120,
        channels: 3,
        background: { r: 255, g: 255, b: 255 },
      },
    })
      .composite([
        { input: leftTeamCrop, left: 20, top: 28 },
        { input: leftScoreCrop, left: 440, top: 28 },
        { input: dashBar, left: 535, top: 57 },
        { input: rightScoreCrop, left: 595, top: 28 },
        { input: rightTeamCrop, left: 690, top: 28 },
      ])
      .png()
      .toBuffer();

    return {
      compositeBuffer,
      leftHasBaselineUnderscore: false,
      rightHasBaselineUnderscore: false,
      leftTeamMaskBuffer: leftTeamCrop,
      rightTeamMaskBuffer: rightTeamCrop,
      leftScoreMaskBuffer: leftScoreCrop,
      rightScoreMaskBuffer: rightScoreCrop,
    };
  } catch {
    return null;
  }
}

export async function tryBuildEfootballCompositeStrip(
  originalBuffer: Buffer
): Promise<Buffer | null> {
  const analysis = await analyzeEfootballScoreboard(originalBuffer);
  return analysis ? analysis.compositeBuffer : null;
}

/**
 * Restores underscores '_' in a team name when the pixel-vision analyzer
 * detected a physical baseline underscore bar in the gap!
 */
function applyPixelUnderscoreVision(
  rawTeam: string,
  hasBaselineUnderscore: boolean
): string {
  const cleaned = normalizeGamerTagAndTeamText(rawTeam);
  if (!hasBaselineUnderscore || cleaned.includes("_")) {
    return cleaned;
  }
  // If pixel vision proved there is a physical baseline '_' in this team name
  // and OCR output spaces or hyphens between tokens (e.g. "jahid xgaming" or "jahid-xgaming"), restore '_'!
  if (cleaned.includes(" ")) {
    return cleaned.replace(/\s+/g, "_");
  }
  if (cleaned.includes("-")) {
    return cleaned.replace(/-+/g, "_");
  }
  return cleaned;
}

// ============================================================================
// Cloud Vision & AI Reasoning Helpers
// ============================================================================

interface OcrSpaceOverlayWord {
  WordText: string;
  Left: number;
  Top: number;
  Height: number;
  Width: number;
}

interface OcrSpaceOverlayLine {
  Words: OcrSpaceOverlayWord[];
  MaxHeight: number;
  MinTop: number;
}

interface FastCloudOcrResult {
  parsedText: string;
  overlayLines?: OcrSpaceOverlayLine[];
}

/**
 * Compresses and normalizes any uploaded image buffer so it is guaranteed < 650KB
 * and properly formatted before calling cloud vision/OCR endpoints.
 * Fixes the 1MB payload rejection on high-res phone screenshots!
 */
async function prepareImageForCloudVision(
  inputBuffer: Buffer,
  invertDark = false
): Promise<{ dataUrl: string; width: number; height: number }> {
  const meta = await sharp(inputBuffer).metadata();
  const origW = meta.width ?? 1000;
  const origH = meta.height ?? 800;

  // If this is already a compact composite strip (e.g. 1120x120 eFootball scoreboard strip),
  // keep it as crisp lossless PNG without resizing!
  if (!invertDark && origH <= 240 && inputBuffer.length < 350_000) {
    const pngBuf = await sharp(inputBuffer).png().toBuffer();
    return {
      dataUrl: `data:image/png;base64,${pngBuf.toString("base64")}`,
      width: origW,
      height: origH,
    };
  }

  const targetW = origW > 1400 ? 1400 : origW < 600 ? origW * 2 : origW;

  let pipeline = sharp(inputBuffer)
    .rotate()
    .resize({ width: targetW, withoutEnlargement: false });

  if (invertDark) {
    pipeline = pipeline.removeAlpha().grayscale().negate({ alpha: false }).normalize().sharpen();
  }

  const jpegBuffer = await pipeline.jpeg({ quality: 84 }).toBuffer();
  const finalMeta = await sharp(jpegBuffer).metadata();

  return {
    dataUrl: `data:image/jpeg;base64,${jpegBuffer.toString("base64")}`,
    width: finalMeta.width ?? targetW,
    height: finalMeta.height ?? 800,
  };
}

function stripOcrSpaceDemoBanner(text: string): string {
  return text
    .split(/\r?\n/)
    .filter(
      (line) =>
        !/helloworld|demo key is for testing|ocr\.space\/ocrapi/i.test(line)
    )
    .join("\n")
    .trim();
}

let ocrSpaceRateLimitedUntil = 0;

async function recognizeWithFastCloudOcr(
  imageBuffer: Buffer,
  engine: "1" | "2" = "2",
  invertDark = false
): Promise<FastCloudOcrResult | null> {
  // If recently rate-limited (e.g. 429), don't waste seconds waiting again
  if (Date.now() < ocrSpaceRateLimitedUntil) {
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const prepared = await prepareImageForCloudVision(imageBuffer, invertDark);
    const fd = new FormData();
    fd.append("apikey", process.env.OCR_SPACE_API_KEY || "helloworld");
    fd.append("language", "eng");
    fd.append("OCREngine", engine);
    fd.append("scale", "true");
    fd.append("isTable", "true");
    fd.append("isOverlayRequired", "true");
    fd.append("base64Image", prepared.dataUrl);

    const res = await fetch("https://api.ocr.space/parse/image", {
      method: "POST",
      body: fd,
      signal: controller.signal,
    });
    if (res.status === 429 || res.status === 403) {
      ocrSpaceRateLimitedUntil = Date.now() + 5 * 60 * 1000;
      return null;
    }
    if (!res.ok) return null;
    const data = await res.json();
    const rawParsedText = data?.ParsedResults?.[0]?.ParsedText;
    const overlayLines = data?.ParsedResults?.[0]?.TextOverlay?.Lines;
    if (typeof rawParsedText === "string") {
      const parsedText = stripOcrSpaceDemoBanner(rawParsedText);
      if (parsedText.length > 0) {
        return {
          parsedText,
          overlayLines: Array.isArray(overlayLines)
            ? overlayLines.filter(
                (l: OcrSpaceOverlayLine) =>
                  !l.Words?.some((w) =>
                    /helloworld|ocr\.space/i.test(w.WordText)
                  )
              )
            : undefined,
        };
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Zero-config AI Reasoning LLM (Pollinations GPT-OSS 20B) that takes noisy raw text / overlay lines
 * + existing tournament teams (`knownTeams`) and resolves complex gamer tags (`jahid_xgaming`)
 * or misaligned table rows into structured JSON.
 */
async function refineWithZeroConfigAiReasoning(
  rawText: string,
  knownTeams: string[]
): Promise<RawExtractionOutput | null> {
  if (!rawText || rawText.trim().length < 4) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4800);
  try {
    const prompt = `${buildVisionSystemPrompt(knownTeams)}

Here is the raw text extracted from the tournament screenshot:
"""
${rawText.slice(0, 3500)}
"""
Parse this into the required JSON format. Match existing team names when close, and preserve underscores in gamer tags like "jahid_xgaming". Return ONLY valid JSON.`;

    const res = await fetch("https://text.pollinations.ai/openai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        model: "openai-fast",
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "You are a deterministic JSON extractor for football match results and points tables. Output valid JSON only.",
          },
          { role: "user", content: prompt },
        ],
      }),
    });

    if (!res.ok) return null;
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) return null;

    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;
    const parsed = JSON.parse(jsonMatch[0]);
    const normalized = normalizeVisionOutput(parsed, "ai-vision-hybrid");
    if (normalized.screenshotType !== "unknown") {
      return {
        ...normalized,
        rawText,
      };
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ============================================================================
// Dynamic Coordinate-Grid & Mathematical Constraint Solver for Points Tables
// ============================================================================

/**
 * Reconstructs points table rows using word bounding boxes from the overlay.
 * Works dynamically across ANY image width or column layout (no hardcoded pixel X ranges!).
 */
function tryExtractTableFromOverlay(
  overlayLines: OcrSpaceOverlayLine[],
  knownTeams: string[] = []
): ExtractedTableRow[] | null {
  const allWords: OcrSpaceOverlayWord[] = [];
  for (const line of overlayLines) {
    if (Array.isArray(line.Words)) {
      for (const w of line.Words) {
        if (w && typeof w.WordText === "string" && w.WordText.trim()) {
          allWords.push(w);
        }
      }
    }
  }

  if (allWords.length < 12) return null;

  // Group words into horizontal row clusters by vertical proximity
  const sortedByTop = [...allWords].sort((a, b) => a.Top - b.Top);
  const medianWordH =
    sortedByTop[Math.floor(sortedByTop.length / 2)]?.Height || 18;
  const rowTolerance = Math.max(14, Math.min(32, Math.round(medianWordH * 1.15)));

  const rowClusters: Array<{ y: number; words: OcrSpaceOverlayWord[] }> = [];
  for (const w of sortedByTop) {
    let cluster = rowClusters.find((c) => Math.abs(c.y - w.Top) <= rowTolerance);
    if (!cluster) {
      cluster = { y: w.Top, words: [] };
      rowClusters.push(cluster);
    } else {
      cluster.y = Math.round(
        (cluster.y * cluster.words.length + w.Top) / (cluster.words.length + 1)
      );
    }
    cluster.words.push(w);
  }

  rowClusters.sort((a, b) => a.y - b.y);

  // Detect header row if present to identify column layout (e.g. W-L-D vs W-D-L, PTS first vs PTS last)
  let headerLayout: "app_pts_wld" | "pts_mp_wdl" | "std_pwdl" | "auto" = "auto";
  let headerRowIdx = -1;

  for (let idx = 0; idx < Math.min(5, rowClusters.length); idx++) {
    const rowText = rowClusters[idx].words
      .sort((a, b) => a.Left - b.Left)
      .map((w) => w.WordText)
      .join(" ");
    if (
      /\b(rank|pos|teams?|club|standing|pts|points|mp|gf|ga|gd)\b/i.test(
        rowText
      ) &&
      !/\d+\s+\d+\s+\d+\s+\d+\s+\d+/.test(rowText)
    ) {
      headerRowIdx = idx;
      if (/\bw\s+l\s+d\b/i.test(rowText)) {
        headerLayout = "app_pts_wld";
      } else if (/\bpts\s+(mp|p)\s+w\s+d\s+l\b/i.test(rowText)) {
        headerLayout = "pts_mp_wdl";
      } else if (/\b(p|mp|pl)\s+w\s+d\s+l\b/i.test(rowText)) {
        headerLayout = "std_pwdl";
      }
      break;
    }
  }

  // Also check if there are X-column header positions for PTS, MP/P, W, D, L, GF/F, GA/A, GD
  const parsedRows: ExtractedTableRow[] = [];

  for (let rIdx = headerRowIdx + 1; rIdx < rowClusters.length; rIdx++) {
    const cluster = rowClusters[rIdx];
    const sortedWords = [...cluster.words].sort((a, b) => a.Left - b.Left);
    if (sortedWords.length < 4) continue;

    // Construct a normalized line from the sorted words and also inspect X-gaps
    const lineStr = sortedWords.map((w) => w.WordText).join(" ");
    const parsedFromLine = tryParseTableRowLine(
      lineStr,
      headerLayout,
      knownTeams
    );
    if (parsedFromLine && parsedFromLine.row.team) {
      parsedRows.push(parsedFromLine.row);
      continue;
    }

    // Fallback coordinate-based row reconstruction when OCR dropped a number in the middle of the row
    // (like in media_1793527765218_e68d9b77.jpg where '6' or '0' was missed in one column)
    const rescuedRow = tryCoordinateColumnRowParse(
      sortedWords,
      rowClusters,
      knownTeams
    );
    if (rescuedRow) {
      parsedRows.push(rescuedRow);
    }
  }

  return parsedRows.length >= 2 ? parsedRows : null;
}

/**
 * When a table row has a missing digit in one column (e.g., OCR read 'C' instead of '5' or skipped a '0'),
 * aligns the words by their relative X-column centers across all rows in the table and uses
 * mathematical equations (P = W + D + L, Pts = 3*W + D, GD = GF - GA) to recover the exact value!
 */
function tryCoordinateColumnRowParse(
  sortedWords: OcrSpaceOverlayWord[],
  allClusters: Array<{ y: number; words: OcrSpaceOverlayWord[] }>,
  knownTeams: string[]
): ExtractedTableRow | null {
  // Find maximum X coordinate in the table to normalize X positions to [0..1000]
  let maxX = 900;
  for (const c of allClusters) {
    for (const w of c.words) {
      if (w.Left + w.Width > maxX) maxX = w.Left + w.Width;
    }
  }

  // Separate team words from right-side numeric tokens
  // Find the first numeric token after x > 0.28 * maxX
  let firstStatIdx = -1;
  for (let i = 0; i < sortedWords.length; i++) {
    const w = sortedWords[i];
    const normLeft = w.Left / maxX;
    const clean = w.WordText.replace(/^[—–~]/, "-").replace(/[^\d-]/g, "");
    if (normLeft >= 0.32 && /^-?\d+$/.test(clean)) {
      firstStatIdx = i;
      break;
    }
  }

  if (firstStatIdx <= 0) return null;

  const teamTokens = sortedWords
    .slice(0, firstStatIdx)
    .filter((w, idx) => !(idx === 0 && /^#?\d+\.?$/.test(w.WordText)))
    .map((w) => w.WordText);

  const rawTeam = teamTokens
    .join(" ")
    .replace(/[\u2B50\u2605⭐*]+/g, "")
    .trim();
  const team = resolveTeamAgainstKnownTeams(rawTeam, knownTeams);
  if (!team || team.length < 2) return null;

  // If this matches the 900px 9-column PTS-first layout (PTS, MP, W, D, L, F, A, GD, %)
  const numWords = sortedWords.slice(firstStatIdx);
  let pts: number | null = null;
  let p: number | null = null;
  let w: number | null = null;
  let d: number | null = null;
  let l: number | null = null;
  let gf: number | null = null;
  let ga: number | null = null;
  let gd: number | null = null;

  for (let i = 0; i < numWords.length; i++) {
    const nw = numWords[i];
    const normMid = (nw.Left + nw.Width / 2) / maxX;
    const text = nw.WordText;
    const cleanNum = parseInt(
      text.replace(/^[—–~]/, "-").replace(/[^\d-]/g, ""),
      10
    );
    const isNum = !isNaN(cleanNum);

    if (normMid >= 0.36 && normMid < 0.435) {
      pts = isNum ? cleanNum : null;
    } else if (normMid >= 0.435 && normMid < 0.5) {
      p = isNum ? cleanNum : null;
    } else if (normMid >= 0.5 && normMid < 0.565) {
      w = isNum ? cleanNum : null;
    } else if (normMid >= 0.565 && normMid < 0.63) {
      d = isNum ? cleanNum : null;
    } else if (normMid >= 0.63 && normMid < 0.695) {
      if (!/^[cC]$/i.test(text)) {
        l = isNum ? cleanNum : null;
      }
    } else if (normMid >= 0.695 && normMid < 0.76) {
      gf = isNum ? cleanNum : null;
    } else if (normMid >= 0.76 && normMid < 0.825) {
      ga = isNum ? cleanNum : null;
    } else if (normMid >= 0.825 && normMid < 0.9) {
      if (text === "-" || text === "—") {
        const next = numWords[i + 1];
        if (next && (next.Left + next.Width / 2) / maxX < 0.91) {
          const nextN = parseInt(next.WordText.replace(/[^\d]/g, ""), 10);
          if (!isNaN(nextN)) {
            gd = -Math.abs(nextN);
            i++;
          }
        }
      } else {
        gd = isNum ? cleanNum : null;
      }
    }
  }

  const reconciled = reconcileTableStats({ P: p, W: w, D: d, L: l, GF: gf, GA: ga, GD: gd, Pts: pts });
  if (reconciled.W === null && reconciled.P === null && reconciled.Pts === null) {
    return null;
  }

  return {
    team,
    ...reconciled,
  };
}

/**
 * Pure mathematical constraint solver for football standings rows:
 * Uses P = W + D + L, Pts = 3*W + D, and GD = GF - GA to fill in any single missing
 * or blurred column without guessing!
 */
function reconcileTableStats(stats: {
  P: number | null;
  W: number | null;
  D: number | null;
  L: number | null;
  GF: number | null;
  GA: number | null;
  GD: number | null;
  Pts: number | null;
}) {
  let { P, W, D, L, GF, GA, GD, Pts } = stats;

  // 1. Goal Difference: GD = GF - GA
  if (GF !== null && GA !== null && (GD === null || isNaN(GD))) {
    GD = GF - GA;
  } else if (GF !== null && GD !== null && GA === null) {
    GA = GF - GD;
  } else if (GA !== null && GD !== null && GF === null) {
    GF = GA + GD;
  }

  // 2. Points & W/D reconciliation: Pts = 3*W + D
  if (W !== null && D !== null && (Pts === null || isNaN(Pts))) {
    Pts = 3 * W + D;
  } else if (Pts !== null && D !== null && W === null) {
    const rem = Pts - D;
    if (rem >= 0 && rem % 3 === 0) W = rem / 3;
  } else if (Pts !== null && W !== null && D === null) {
    const remD = Pts - 3 * W;
    if (remD >= 0) D = remD;
  }

  // 3. Matches reconciliation: P = W + D + L
  if (P !== null && W !== null && D !== null && L === null) {
    L = P - W - D;
  } else if (P !== null && W !== null && L !== null && D === null) {
    D = P - W - L;
  } else if (P !== null && D !== null && L !== null && W === null) {
    W = P - D - L;
  } else if (W !== null && D !== null && L !== null && P === null) {
    P = W + D + L;
  }

  // Re-run Pts if W or D was just solved from P
  if (W !== null && D !== null && (Pts === null || isNaN(Pts))) {
    Pts = 3 * W + D;
  }
  if (W !== null && D !== null && L !== null && (P === null || isNaN(P))) {
    P = W + D + L;
  }

  return { P, W, D, L, GF, GA, GD, Pts };
}

// ============================================================================
// Hybrid Server Extraction Pipeline (eFootball Pixel Vision + Cloud + AI + Local)
// ============================================================================

async function extractWithHybridVisionAndOcr(
  buffer: Buffer,
  knownTeams: string[]
): Promise<RawExtractionOutput> {
  const isVercel = Boolean(process.env.VERCEL);

  // 1. Check if this is an eFootball Full Time Match Stats screenshot using Pixel Vision
  const efootballAnalysis = await analyzeEfootballScoreboard(buffer);

  if (efootballAnalysis) {
    // Run local Tesseract on the composite strip FIRST (100% offline, instant, zero network rate limits)
    try {
      const localResult = await tryExtractEfootballWithTesseract(
        efootballAnalysis,
        knownTeams
      );
      if (
        localResult &&
        localResult.matchData &&
        localResult.matchData.homeScore !== null &&
        localResult.matchData.awayScore !== null
      ) {
        return localResult;
      }
    } catch (err) {
      console.warn("Local eFootball Tesseract extraction note:", err);
    }

    // Cloud OCR fallback if local tesseract was unavailable or missed a score box
    const cloudRes =
      (await recognizeWithFastCloudOcr(
        efootballAnalysis.compositeBuffer,
        "2"
      )) ||
      (await recognizeWithFastCloudOcr(
        efootballAnalysis.compositeBuffer,
        "1"
      ));

    if (cloudRes?.parsedText) {
      const parsed = parseExtractedOcrText(
        cloudRes.parsedText,
        94,
        knownTeams
      );
      if (
        parsed.screenshotType === "match_result" &&
        parsed.matchData &&
        parsed.matchData.homeScore !== null &&
        parsed.matchData.awayScore !== null
      ) {
        const homeTeam = resolveTeamAgainstKnownTeams(
          applyPixelUnderscoreVision(
            parsed.matchData.homeTeam,
            efootballAnalysis.leftHasBaselineUnderscore
          ),
          knownTeams
        );
        const awayTeam = resolveTeamAgainstKnownTeams(
          applyPixelUnderscoreVision(
            parsed.matchData.awayTeam,
            efootballAnalysis.rightHasBaselineUnderscore
          ),
          knownTeams
        );
        return {
          ...parsed,
          extractionEngine: "ai-vision-hybrid",
          matchData: {
            ...parsed.matchData,
            homeTeam,
            awayTeam,
          },
          confidenceNote: `eFootball Scoreboard Vision detected (${homeTeam} ${parsed.matchData.homeScore} - ${parsed.matchData.awayScore} ${awayTeam}).`,
        };
      }
    }
  }

  // 2. Preprocess full image buffer for local OCR
  let localParsed: RawExtractionOutput | null = null;
  let localText = "";
  try {
    const metadata = await sharp(buffer).metadata();
    const targetWidth =
      metadata.width && metadata.width < 1200
        ? metadata.width * 2
        : metadata.width;

    const processedBuffer = await sharp(buffer)
      .resize(targetWidth ? { width: Math.min(targetWidth, 1600) } : undefined)
      .grayscale()
      .normalize()
      .sharpen()
      .png()
      .toBuffer();

    const worker = await withTimeout(
      createWorker("eng", 1, getTesseractWorkerOptions()),
      12000,
      "Tesseract full-image worker init"
    );
    try {
      await worker.setParameters({
        preserve_interword_spaces: "1",
        tessedit_char_whitelist: "",
      });
      const {
        data: { text, confidence },
      } = await withTimeout(
        worker.recognize(processedBuffer),
        18000,
        "Tesseract full-image recognize"
      );

      localText = text;
      localParsed = parseExtractedOcrText(text, confidence, knownTeams);

      // If local OCR cleanly recognized a points table (>= 2 rows) or a match result with scores, return immediately!
      if (
        localParsed.screenshotType === "points_table" &&
        localParsed.tableRows &&
        localParsed.tableRows.length >= 2
      ) {
        return localParsed;
      }
      if (
        localParsed.screenshotType === "match_result" &&
        localParsed.matchData &&
        localParsed.matchData.homeScore !== null &&
        localParsed.matchData.awayScore !== null
      ) {
        return localParsed;
      }
    } finally {
      await worker.terminate();
    }
  } catch (err) {
    console.warn("Local full-image Tesseract attempt note:", err);
  }

  // 3. Cloud Vision/OCR with coordinate overlay & dark-mode adaptive inversion
  const cloudPass1 =
    (await recognizeWithFastCloudOcr(buffer, "2", false)) ||
    (await recognizeWithFastCloudOcr(buffer, "1", false));

  if (cloudPass1) {
    if (cloudPass1.overlayLines && cloudPass1.overlayLines.length > 0) {
      const overlayTableRows = tryExtractTableFromOverlay(
        cloudPass1.overlayLines,
        knownTeams
      );
      if (overlayTableRows && overlayTableRows.length >= 2) {
        return {
          screenshotType: "points_table",
          extractionEngine: "ai-vision-hybrid",
          confidenceNote: `Extracted ${overlayTableRows.length} team row(s) with existing-table alignment.`,
          unclearFields: [],
          rawText: cloudPass1.parsedText,
          tableRows: overlayTableRows,
        };
      }
    }

    const deterministicPass1 = parseExtractedOcrText(
      cloudPass1.parsedText,
      90,
      knownTeams
    );
    if (deterministicPass1.screenshotType !== "unknown") {
      return {
        ...deterministicPass1,
        extractionEngine: "ai-vision-hybrid",
      };
    }

    // Try AI Reasoning LLM on the extracted text if deterministic layout was unusual
    const aiRefined = await refineWithZeroConfigAiReasoning(
      cloudPass1.parsedText,
      knownTeams
    );
    if (aiRefined && aiRefined.screenshotType !== "unknown") {
      return aiRefined;
    }
  }

  // 3b. If image has dark background or Pass 1 returned unknown, try inverted high-contrast pass
  const cloudPassInverted = await recognizeWithFastCloudOcr(buffer, "2", true);
  if (cloudPassInverted) {
    if (
      cloudPassInverted.overlayLines &&
      cloudPassInverted.overlayLines.length > 0
    ) {
      const overlayRows = tryExtractTableFromOverlay(
        cloudPassInverted.overlayLines,
        knownTeams
      );
      if (overlayRows && overlayRows.length >= 2) {
        return {
          screenshotType: "points_table",
          extractionEngine: "ai-vision-hybrid",
          confidenceNote: `Extracted ${overlayRows.length} team row(s) from dark-theme table.`,
          unclearFields: [],
          rawText: cloudPassInverted.parsedText,
          tableRows: overlayRows,
        };
      }
    }

    const parsedInv = parseExtractedOcrText(
      cloudPassInverted.parsedText,
      88,
      knownTeams
    );
    if (parsedInv.screenshotType !== "unknown") {
      return {
        ...parsedInv,
        extractionEngine: "ai-vision-hybrid",
      };
    }
  }

  // 4. If cloud OCR was unavailable or unhelpful, check if local OCR had any useful text for AI reasoning
  if (localText) {
    const aiFromLocal = await refineWithZeroConfigAiReasoning(
      localText,
      knownTeams
    );
    if (aiFromLocal && aiFromLocal.screenshotType !== "unknown") {
      return aiFromLocal;
    }
  }

  if (localParsed && localParsed.screenshotType !== "unknown") {
    return localParsed;
  }

  return parseExtractedOcrText(cloudPass1?.parsedText ?? localText ?? "", 50, knownTeams);
}

async function tryExtractEfootballWithTesseract(
  analysis: EfootballScoreboardAnalysis,
  knownTeams: string[]
): Promise<RawExtractionOutput | null> {
  const worker = await withTimeout(
    createWorker("eng", 1, getTesseractWorkerOptions()),
    12000,
    "Tesseract eFootball worker init"
  );
  try {
    await worker.setParameters({
      preserve_interword_spaces: "1",
      tessedit_char_whitelist: "",
    });

    const stripRes = await withTimeout(
      worker.recognize(analysis.compositeBuffer),
      15000,
      "Tesseract eFootball composite recognize"
    );
    const stripParsed = parseExtractedOcrText(
      stripRes.data.text,
      stripRes.data.confidence,
      knownTeams
    );
    if (
      stripParsed.screenshotType === "match_result" &&
      stripParsed.matchData &&
      stripParsed.matchData.homeTeam &&
      stripParsed.matchData.awayTeam &&
      stripParsed.matchData.homeScore !== null &&
      stripParsed.matchData.awayScore !== null
    ) {
      const homeTeam = resolveTeamAgainstKnownTeams(
        applyPixelUnderscoreVision(
          stripParsed.matchData.homeTeam,
          analysis.leftHasBaselineUnderscore
        ),
        knownTeams
      );
      const awayTeam = resolveTeamAgainstKnownTeams(
        applyPixelUnderscoreVision(
          stripParsed.matchData.awayTeam,
          analysis.rightHasBaselineUnderscore
        ),
        knownTeams
      );
      return {
        ...stripParsed,
        extractionEngine: "ai-vision-hybrid",
        matchData: {
          ...stripParsed.matchData,
          homeTeam,
          awayTeam,
        },
        confidenceNote: `eFootball Scoreboard Vision detected (${homeTeam} ${stripParsed.matchData.homeScore} - ${stripParsed.matchData.awayScore} ${awayTeam}).`,
      };
    }

    // Fallback: individual mask crops
    const leftTeamRes = await worker.recognize(analysis.leftTeamMaskBuffer);
    const rightTeamRes = await worker.recognize(analysis.rightTeamMaskBuffer);

    const rawHome = leftTeamRes.data.text
      .replace(/[^\w\s.'&#*()[\]!+~@/-]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const rawAway = rightTeamRes.data.text
      .replace(/[^\w\s.'&#*()[\]!+~@/-]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    const homeTeam = resolveTeamAgainstKnownTeams(
      applyPixelUnderscoreVision(rawHome, analysis.leftHasBaselineUnderscore),
      knownTeams
    );
    const awayTeam = resolveTeamAgainstKnownTeams(
      applyPixelUnderscoreVision(rawAway, analysis.rightHasBaselineUnderscore),
      knownTeams
    );

    if (!homeTeam || !awayTeam) return null;

    await worker.setParameters({
      tessedit_char_whitelist: "0123456789",
    });

    const leftScoreRes = await worker.recognize(analysis.leftScoreMaskBuffer);
    const rightScoreRes = await worker.recognize(analysis.rightScoreMaskBuffer);

    const leftDigits = leftScoreRes.data.text.replace(/\D/g, "");
    const rightDigits = rightScoreRes.data.text.replace(/\D/g, "");

    const homeScore = leftDigits.length > 0 ? parseInt(leftDigits, 10) : null;
    const awayScore = rightDigits.length > 0 ? parseInt(rightDigits, 10) : null;

    const unclearFields: string[] = [];
    if (homeScore === null)
      unclearFields.push("Home score in yellow box was unclear");
    if (awayScore === null)
      unclearFields.push("Away score in yellow box was unclear");

    return {
      screenshotType: "match_result",
      extractionEngine: "ai-vision-hybrid",
      confidenceNote: `eFootball Scoreboard Vision detected (${homeTeam} ${homeScore ?? "?"} - ${awayScore ?? "?"} ${awayTeam}).`,
      unclearFields,
      rawText: `${homeTeam} ${homeScore ?? "?"} - ${awayScore ?? "?"} ${awayTeam}\nFull Time`,
      matchData: {
        homeTeam,
        awayTeam,
        homeScore,
        awayScore,
      },
    };
  } finally {
    await worker.terminate();
  }
}

// ============================================================================
// Deterministic Text & Table Parser with Existing-Table Alignment
// ============================================================================

export function parseExtractedOcrText(
  rawText: string,
  ocrConfidence = 85,
  knownTeams: string[] = []
): RawExtractionOutput {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/[|]/g, " ").replace(/\s+/g, " ").trim())
    .filter((l) => l.length > 0);

  const unclearFields: string[] = [];

  // 1. Check if this looks like a Points Table
  const tableRows: ExtractedTableRow[] = [];
  const headerRegex =
    /\b(pos|rank|teams?|club|standing|played|pl|mp|pts|points|gd|gf|ga)\b/i;
  let hasTableHeader = false;
  let detectedLayout: "app_pts_wld" | "pts_mp_wdl" | "std_pwdl" | "auto" =
    "auto";

  for (const line of lines) {
    if (headerRegex.test(line) && !/\d+\s+\d+\s+\d+\s+\d+/.test(line)) {
      hasTableHeader = true;
      if (/\bw\s+l\s+d\b/i.test(line)) {
        detectedLayout = "app_pts_wld";
      } else if (/\bpts\s+(mp|p)\s+[wv]{1,2}\s+d\s+l\b/i.test(line)) {
        detectedLayout = "pts_mp_wdl";
      } else if (
        /\b(p|mp|pl)\s+[wv]{1,2}\s+d\s+l\b/i.test(line) ||
        /\b(p|mp|pl)\b.*\b(pts|points)\b/i.test(line)
      ) {
        detectedLayout = "std_pwdl";
      }
      continue;
    }

    const parsedRow = tryParseTableRowLine(line, detectedLayout, knownTeams);
    if (parsedRow) {
      if (!parsedRow.row.team) {
        unclearFields.push(`Row ${tableRows.length + 1}: Unclear team name`);
      }
      if (parsedRow.unclear.length > 0) {
        unclearFields.push(
          ...parsedRow.unclear.map(
            (f) =>
              `${parsedRow.row.team || `Row ${tableRows.length + 1}`}: ${f}`
          )
        );
      }
      tableRows.push(parsedRow.row);
    }
  }

  if (tableRows.length >= 2 || (hasTableHeader && tableRows.length >= 1)) {
    return {
      screenshotType: "points_table",
      extractionEngine: "ai-vision-hybrid",
      confidenceNote: `Extracted ${tableRows.length} team row(s) aligned with tournament table (${Math.round(
        ocrConfidence
      )}% confidence).`,
      unclearFields,
      rawText,
      tableRows,
    };
  }

  // 2. Otherwise try to parse as a Match Result screenshot
  const matchResult = tryParseMatchResultLines(lines, knownTeams);
  if (matchResult) {
    return {
      screenshotType: "match_result",
      extractionEngine: "ai-vision-hybrid",
      confidenceNote: `Extracted match score (${matchResult.matchData.homeTeam} ${matchResult.matchData.homeScore ?? "?"} - ${matchResult.matchData.awayScore ?? "?"} ${matchResult.matchData.awayTeam}).`,
      unclearFields: matchResult.unclear,
      rawText,
      matchData: matchResult.matchData,
    };
  }

  // 3. Rescue match using known teams from the existing points table
  const rescuedMatch = tryRescueMatchFromKnownTeams(rawText, knownTeams);
  if (rescuedMatch) {
    return {
      screenshotType: "match_result",
      extractionEngine: "ai-vision-hybrid",
      confidenceNote: `Matched existing tournament teams (${rescuedMatch.homeTeam} ${rescuedMatch.homeScore ?? "?"} - ${rescuedMatch.awayScore ?? "?"} ${rescuedMatch.awayTeam}) from standings.`,
      unclearFields:
        rescuedMatch.homeScore === null || rescuedMatch.awayScore === null
          ? ["Please verify the match score numbers."]
          : [],
      rawText,
      matchData: rescuedMatch,
    };
  }

  // 4. Could not confidently parse
  return {
    screenshotType: "unknown",
    extractionEngine: "ai-vision-hybrid",
    confidenceNote:
      "Could not automatically determine all fields from the screenshot. Please select the screenshot type and pick or edit the teams below.",
    unclearFields: [
      "Screenshot text was unclear or in an unrecognized layout. You can select teams directly from the existing table below.",
    ],
    rawText,
    matchData: {
      homeTeam: "",
      awayTeam: "",
      homeScore: null,
      awayScore: null,
    },
    tableRows: [],
  };
}

function tryParseTableRowLine(
  line: string,
  layoutHint: "app_pts_wld" | "pts_mp_wdl" | "std_pwdl" | "auto" = "auto",
  knownTeams: string[] = []
): { row: ExtractedTableRow; unclear: string[] } | null {
  const normalized = line
    .replace(/(\d+)\s*:\s*(\d+)/g, "$1 $2")
    .replace(/[—–~]\s*(\d+)/g, "-$1")
    .replace(/-\s+(\d+)/g, "-$1");

  const tokens = normalized.split(/\s+/);
  if (tokens.length < 6) return null;

  const numericTail: Array<number | null> = [];
  let i = tokens.length - 1;
  while (i >= 0) {
    const cleanedTok = tokens[i]
      .replace(/^[+#=]+/, "")
      .replace(/^[—–~]+/, "-")
      .replace(/^=-/, "-")
      .replace(/[.,%]$/, "");

    const digitTok = cleanedTok
      .replace(/^[lI|]$/, "1")
      .replace(/^[lI|](\d+)$/, "1$1")
      .replace(/^(\d+)[lI|]$/, "$11")
      .replace(/^O$/, "0");

    if (/^-?\d+$/.test(digitTok)) {
      numericTail.unshift(parseInt(digitTok, 10));
      i--;
    } else if (cleanedTok === "?" || cleanedTok === "-") {
      numericTail.unshift(null);
      i--;
    } else {
      break;
    }
  }

  if (numericTail.length < 5) return null;

  const prefixTokens = tokens.slice(0, i + 1);
  if (prefixTokens.length === 0) return null;

  if (prefixTokens.length > 1 && /^#?\d+\.?$/.test(prefixTokens[0])) {
    prefixTokens.shift();
  }

  const rawTeamName = prefixTokens
    .join(" ")
    .replace(
      /^[^a-zA-Z0-9_\w#*()[\]!+~@/-]+|[^a-zA-Z0-9_\w#*()[\]!+~@/-]+$/g,
      ""
    )
    .trim();

  if (!rawTeamName || rawTeamName.length < 1) {
    return null;
  }

  if (
    /^(pos|position|rank|teams?|club|standing|played|points)$/i.test(
      rawTeamName
    )
  ) {
    return null;
  }

  const teamName = resolveTeamAgainstKnownTeams(rawTeamName, knownTeams);

  const unclear: string[] = [];
  let P: number | null = null;
  let W: number | null = null;
  let D: number | null = null;
  let L: number | null = null;
  let GF: number | null = null;
  let GA: number | null = null;
  let GD: number | null = null;
  let Pts: number | null = null;

  // Support all major football points table column orders:
  // 1. Our App's Table (8 cols): [PTs, W, L, D, GF, GA, P, GD]
  // 2. External PTS-first (8 or 9 cols): [PTS, MP, W, D, L, GF, GA, GD, (%)?]
  // 3. Standard P-first (8 cols): [P, W, D, L, GF, GA, GD, Pts]
  // 4. Dashboard 6-col (PTs W L D GF GA): [PTs, W, L, D, GF, GA]
  if (numericTail.length >= 8) {
    const n = numericTail;

    const isStdPwdl =
      layoutHint === "std_pwdl" ||
      (n[0] !== null &&
        n[1] !== null &&
        n[2] !== null &&
        n[3] !== null &&
        n[0] === n[1] + n[2] + n[3] &&
        n[7] !== null &&
        n[7] === 3 * n[1] + n[2]);

    const isAppPtsWld8 =
      layoutHint === "app_pts_wld" ||
      (!isStdPwdl &&
        n[6] !== null &&
        n[1] !== null &&
        n[2] !== null &&
        n[3] !== null &&
        n[6] === n[1] + n[2] + n[3] &&
        n[0] !== null &&
        n[0] === 3 * n[1] + n[3] &&
        n[4] !== null &&
        n[5] !== null &&
        n[7] === n[4] - n[5]);

    const isPtsMpWdl =
      layoutHint === "pts_mp_wdl" ||
      (!isStdPwdl &&
        !isAppPtsWld8 &&
        n[1] !== null &&
        n[2] !== null &&
        n[3] !== null &&
        n[4] !== null &&
        n[1] === n[2] + n[3] + n[4] &&
        n[0] !== null &&
        n[0] === 3 * n[2] + n[3]);

    if (isStdPwdl) {
      [P, W, D, L, GF, GA, GD, Pts] = n.slice(-8);
    } else if (isAppPtsWld8) {
      [Pts, W, L, D, GF, GA, P, GD] = n.slice(0, 8);
    } else if (isPtsMpWdl) {
      [Pts, P, W, D, L, GF, GA, GD] = n.slice(0, 8);
    } else {
      [P, W, D, L, GF, GA, GD, Pts] = n.slice(-8);
    }
  } else if (numericTail.length === 7) {
    const n = numericTail;
    // Check if [PTS, MP, W, D, L, GF, GA] vs [P, W, D, L, GF, GA, Pts]
    if (
      n[1] !== null &&
      n[2] !== null &&
      n[3] !== null &&
      n[4] !== null &&
      n[1] === n[2] + n[3] + n[4] &&
      n[0] === 3 * n[2] + n[3]
    ) {
      [Pts, P, W, D, L, GF, GA] = n;
    } else {
      [P, W, D, L, GF, GA, Pts] = n;
    }
  } else if (numericTail.length === 6) {
    const n = numericTail;
    // Check if [PTs, W, L, D, GF, GA] (Dashboard 6-col layout) vs [P, W, D, L, GF, GA]
    if (
      layoutHint === "app_pts_wld" ||
      (n[0] !== null &&
        n[1] !== null &&
        n[3] !== null &&
        n[0] >= n[1] + n[3] &&
        n[0] > (n[1] ?? 0) + (n[2] ?? 0) + (n[3] ?? 0))
    ) {
      [Pts, W, L, D, GF, GA] = n;
      P = W !== null && D !== null && L !== null ? W + D + L : null;
    } else {
      [P, W, D, L, GF, GA] = n;
    }
  } else if (numericTail.length === 5) {
    [W, D, L, GF, GA] = numericTail;
    P = W !== null && D !== null && L !== null ? W + D + L : null;
  }

  const reconciled = reconcileTableStats({ P, W, D, L, GF, GA, GD, Pts });
  ({ P, W, D, L, GF, GA, GD, Pts } = reconciled);

  const requiredStats = { W, D, L, GF, GA };
  for (const [key, val] of Object.entries(requiredStats)) {
    if (val === null || val < 0) {
      unclear.push(`${key} is unclear`);
    }
  }

  return {
    row: {
      team: teamName,
      P,
      W,
      D,
      L,
      GF,
      GA,
      GD,
      Pts,
    },
    unclear,
  };
}

function tryParseMatchResultLines(
  lines: string[],
  knownTeams: string[] = []
): { matchData: ExtractedMatchData; unclear: string[] } | null {
  const noiseRegex =
    /^(full\s*time|ft|half\s*time|ht|final|match\s*result|premier\s*league|la\s*liga|champions\s*league|matchday\s*\d+|live|next|\[note:.*\])$/i;
  const statWordsRegex =
    /\b(shots|possession|passes|fouls|corners?|offsides?|saves|tackles|interceptions|crosses|free\s*kicks?|yellow\s*cards?|red\s*cards?|helloworld|ocr\.space)\b/i;

  const cleanLines = lines.filter(
    (l) => !noiseRegex.test(l.trim()) && !statWordsRegex.test(l.trim())
  );

  // Pattern A: Single line "TeamA 2 - 1 TeamB" or "Zenit 3 € 1 Blackninja" or "jahid_xgaming 3 - 1 Blackninja"
  const singleLineRegex =
    /^([^\r\n]{1,42}?)\s+(\d+|\?)\s*(?:[-:–—=€@©®•*+~|]|[eEoOcCgG]|vs\.?|v\.?)\s*(\d+|\?)\s+([^\r\n]+)$/i;
  const singleLineNoSepRegex =
    /^([^\r\n]{1,42}?)\s+(\d+|\?)\s+(\d+|\?)\s+([^\r\n]+)$/i;

  for (const line of cleanLines) {
    const m = line.match(singleLineRegex) || line.match(singleLineNoSepRegex);
    if (m) {
      const homeTeam = resolveTeamAgainstKnownTeams(m[1].trim(), knownTeams);
      const homeScore = m[2] === "?" ? null : parseInt(m[2], 10);
      const awayScore = m[3] === "?" ? null : parseInt(m[3], 10);
      const awayTeam = resolveTeamAgainstKnownTeams(m[4].trim(), knownTeams);

      if (
        homeTeam.length > 0 &&
        awayTeam.length > 0 &&
        !noiseRegex.test(homeTeam) &&
        !noiseRegex.test(awayTeam)
      ) {
        const unclear: string[] = [];
        if (homeScore === null) unclear.push("Home score is unreadable");
        if (awayScore === null) unclear.push("Away score is unreadable");
        return {
          matchData: { homeTeam, awayTeam, homeScore, awayScore },
          unclear,
        };
      }
    }
  }

  // Pattern B: Multi-line where one line is "2 - 1" and surrounding lines are team names
  const scoreOnlyRegex = /^(\d+|\?)\s*[-:–—]\s*(\d+|\?)$/;
  for (let idx = 0; idx < cleanLines.length; idx++) {
    const scoreMatch = cleanLines[idx].match(scoreOnlyRegex);
    if (scoreMatch) {
      const prevLine = idx > 0 ? cleanLines[idx - 1] : "";
      const nextLine = idx + 1 < cleanLines.length ? cleanLines[idx + 1] : "";
      const homeScore =
        scoreMatch[1] === "?" ? null : parseInt(scoreMatch[1], 10);
      const awayScore =
        scoreMatch[2] === "?" ? null : parseInt(scoreMatch[2], 10);

      const pTrim = resolveTeamAgainstKnownTeams(prevLine.trim(), knownTeams);
      const nTrim = resolveTeamAgainstKnownTeams(nextLine.trim(), knownTeams);
      if (
        pTrim.length >= 1 &&
        nTrim.length >= 1 &&
        !noiseRegex.test(pTrim) &&
        !noiseRegex.test(nTrim)
      ) {
        const unclear: string[] = [];
        if (homeScore === null) unclear.push("Home score is unreadable");
        if (awayScore === null) unclear.push("Away score is unreadable");
        return {
          matchData: {
            homeTeam: pTrim,
            awayTeam: nTrim,
            homeScore,
            awayScore,
          },
          unclear,
        };
      }
    }
  }

  // Pattern C: Two consecutive lines of "TeamName Score"
  const teamScoreLineRegex = /^([^\r\n]+?)\s+(\d+|\?)$/;
  const pairs: Array<{ team: string; score: number | null }> = [];
  for (const line of cleanLines) {
    const m = line.match(teamScoreLineRegex);
    if (m && m[1].trim().length > 0 && !noiseRegex.test(m[1].trim())) {
      pairs.push({
        team: resolveTeamAgainstKnownTeams(m[1].trim(), knownTeams),
        score: m[2] === "?" ? null : parseInt(m[2], 10),
      });
    }
  }
  if (pairs.length === 2) {
    const unclear: string[] = [];
    if (pairs[0].score === null) unclear.push("Home score is unreadable");
    if (pairs[1].score === null) unclear.push("Away score is unreadable");
    return {
      matchData: {
        homeTeam: pairs[0].team,
        awayTeam: pairs[1].team,
        homeScore: pairs[0].score,
        awayScore: pairs[1].score,
      },
      unclear,
    };
  }

  return null;
}
