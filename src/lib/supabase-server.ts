import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "crypto";
import fs from "fs/promises";
import os from "os";
import path from "path";
import {
  applyMatchResultToTable,
  buildTableFromExtractedRows,
  checkHomeAwayDuplicate,
   computeRowStats,
  createMatchSignature,
  normalizeTeamName,
  reverseMatchResultFromTable,
  sortAndRankStandings,
} from "./table-engine.ts";
import type {
  ExtractedTableRow,
  MatchRecord,
  ScreenshotType,
  TeamLogoMap,
  TeamStanding,
  UploadedScreenshotRecord,
} from "./types.ts";

const BUCKET_NAME = process.env.SUPABASE_STORAGE_BUCKET || "screenshots";

export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  )?.trim();

  return Boolean(
    url &&
      key &&
      url.startsWith("http") &&
      !url.includes("your-project-id.supabase.co") &&
      key !== "your-supabase-service-role-key" &&
      key !== "your-supabase-anon-key"
  );
}

export function getSupabaseServerClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  )?.trim();

  if (!url || !key) {
    throw new Error(
      "Missing Supabase environment variables (NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY / NEXT_PUBLIC_SUPABASE_ANON_KEY)."
    );
  }

  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

// ============================================================================
// Local Server File Store (Used ONLY in local dev before .env.local is set;
// NEVER uses browser localStorage)
// ============================================================================

interface LocalServerStore {
  pointsTable: TeamStanding[];
  screenshots: UploadedScreenshotRecord[];
  matches: MatchRecord[];
  teamLogos?: TeamLogoMap;
}

const IS_VERCEL = Boolean(process.env.VERCEL);
const BUNDLED_DB_FILE = path.join(process.cwd(), ".data", "server-db.json");
const LOCAL_DB_DIR = IS_VERCEL
  ? path.join(os.tmpdir(), "football-tracker-data")
  : path.join(process.cwd(), ".data");
const LOCAL_DB_FILE = path.join(LOCAL_DB_DIR, "server-db.json");
const LOCAL_UPLOAD_DIR = path.join(process.cwd(), "public", "uploads");

async function readLocalStore(): Promise<LocalServerStore> {
  try {
    const raw = await fs.readFile(LOCAL_DB_FILE, "utf8");
    const data = JSON.parse(raw) as LocalServerStore;
    return {
      pointsTable: Array.isArray(data.pointsTable) ? data.pointsTable : [],
      screenshots: Array.isArray(data.screenshots) ? data.screenshots : [],
      matches: Array.isArray(data.matches) ? data.matches : [],
      teamLogos:
        data.teamLogos && typeof data.teamLogos === "object"
          ? data.teamLogos
          : {},
    };
  } catch {
    if (IS_VERCEL) {
      try {
        const bundledRaw = await fs.readFile(BUNDLED_DB_FILE, "utf8");
        const bundledData = JSON.parse(bundledRaw) as LocalServerStore;
        return {
          pointsTable: Array.isArray(bundledData.pointsTable)
            ? bundledData.pointsTable
            : [],
          screenshots: Array.isArray(bundledData.screenshots)
            ? bundledData.screenshots
            : [],
          matches: Array.isArray(bundledData.matches)
            ? bundledData.matches
            : [],
        };
      } catch {
        // Ignore if no bundled seed file exists
      }
    }
    return { pointsTable: [], screenshots: [], matches: [] };
  }
}

async function writeLocalStore(store: LocalServerStore): Promise<void> {
  await fs.mkdir(LOCAL_DB_DIR, { recursive: true });
  await fs.writeFile(LOCAL_DB_FILE, JSON.stringify(store, null, 2), "utf8");
}

/**
 * On Vercel Serverless (when Supabase is not yet configured), different API routes
 * run in isolated Lambda containers with separate /tmp directories.
 * This helper hydrates an empty /tmp store from client-supplied backup state before mutating.
 */
export async function syncLocalStoreFromBackup(backup?: {
  standings?: TeamStanding[];
  recentMatches?: MatchRecord[];
  teamLogos?: TeamLogoMap;
}): Promise<void> {
  if (isSupabaseConfigured() || !backup) return;
  const store = await readLocalStore();
  let changed = false;

  if (backup.teamLogos && typeof backup.teamLogos === "object") {
    const merged = { ...backup.teamLogos, ...(store.teamLogos ?? {}) };
    if (
      Object.keys(merged).length !== Object.keys(store.teamLogos ?? {}).length
    ) {
      store.teamLogos = merged;
      changed = true;
    }
  }

  if (
    store.pointsTable.length === 0 &&
    Array.isArray(backup.standings) &&
    backup.standings.length > 0
  ) {
    store.pointsTable = sortAndRankStandings(backup.standings);
    changed = true;
  }

  if (
    store.matches.length === 0 &&
    Array.isArray(backup.recentMatches) &&
    backup.recentMatches.length > 0
  ) {
    store.matches = backup.recentMatches;
    changed = true;
  }

  if (changed) {
    await writeLocalStore(store);
  }
}

// ============================================================================
// Team Logos (normalized team name -> small image data URL)
// ============================================================================

const MAX_LOGO_DATA_URL_LENGTH = 200_000;

function isValidLogoUrl(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= MAX_LOGO_DATA_URL_LENGTH &&
    (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(value) ||
      /^https:\/\//i.test(value))
  );
}

export async function getTeamLogos(): Promise<TeamLogoMap> {
  if (isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseServerClient();
      const { data, error } = await supabase
        .from("team_logos")
        .select("team_normalized, logo_url");
      if (error || !data) return {};
      const map: TeamLogoMap = {};
      for (const row of data) {
        if (row.team_normalized && row.logo_url) {
          map[row.team_normalized] = row.logo_url;
        }
      }
      return map;
    } catch {
      return {};
    }
  }
  const store = await readLocalStore();
  return store.teamLogos ?? {};
}

/**
 * Saves (or removes, when value is null) logos keyed by team name.
 * Team names are normalized so "Zenit" and "zenit " share the same logo.
 */
export async function saveTeamLogos(
  entries: Record<string, string | null | undefined>
): Promise<TeamLogoMap> {
  const toSet: TeamLogoMap = {};
  const toRemove: string[] = [];
  for (const [team, logo] of Object.entries(entries)) {
    const norm = normalizeTeamName(team);
    if (!norm) continue;
    if (logo === null) toRemove.push(norm);
    else if (isValidLogoUrl(logo)) toSet[norm] = logo;
  }

  if (isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseServerClient();
      const rows = Object.entries(toSet).map(([norm, url]) => ({
        team_normalized: norm,
        logo_url: url,
        updated_at: new Date().toISOString(),
      }));
      if (rows.length > 0) {
        await supabase
          .from("team_logos")
          .upsert(rows, { onConflict: "team_normalized" });
      }
      if (toRemove.length > 0) {
        await supabase
          .from("team_logos")
          .delete()
          .in("team_normalized", toRemove);
      }
    } catch (err) {
      console.warn("Saving team logos failed (is the team_logos table created?):", err);
    }
    return getTeamLogos();
  }

  const store = await readLocalStore();
  const next: TeamLogoMap = { ...(store.teamLogos ?? {}), ...toSet };
  for (const norm of toRemove) delete next[norm];
  store.teamLogos = next;
  await writeLocalStore(store);
  return next;
}

// ============================================================================
// Repository Operations (Supabase PostgreSQL + Storage Primary)
// ============================================================================

export async function uploadScreenshotAndSaveRecord(params: {
  buffer: Buffer;
  fileName: string;
  mimeType: string;
  screenshotType: ScreenshotType;
  extractionEngine: string;
  rawText: string;
  extractedPayload: Record<string, unknown>;
}): Promise<UploadedScreenshotRecord> {
  const id = randomUUID();
  const ext = getSafeExtension(params.fileName, params.mimeType);
  const storagePath = `uploads/${Date.now()}-${id}${ext}`;
  const createdAt = new Date().toISOString();

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseServerClient();

    const { error: uploadError } = await supabase.storage
      .from(BUCKET_NAME)
      .upload(storagePath, params.buffer, {
        contentType: params.mimeType,
        upsert: false,
      });

    if (uploadError) {
      throw new Error(
        `Supabase Storage upload failed: ${uploadError.message}. Ensure bucket "${BUCKET_NAME}" exists (run supabase/schema.sql).`
      );
    }

    const { data: publicUrlData } = supabase.storage
      .from(BUCKET_NAME)
      .getPublicUrl(storagePath);

    const publicUrl = publicUrlData.publicUrl;

    const { data, error: dbError } = await supabase
      .from("uploaded_screenshots")
      .insert({
        id,
        file_name: params.fileName,
        mime_type: params.mimeType,
        storage_path: storagePath,
        public_url: publicUrl,
        screenshot_type: params.screenshotType,
        extraction_engine: params.extractionEngine,
        raw_text: params.rawText,
        extracted_payload: params.extractedPayload,
        confirmed: false,
      })
      .select()
      .single();

    if (dbError) {
      throw new Error(
        `Supabase DB insert failed: ${dbError.message}. Ensure supabase/schema.sql has been executed.`
      );
    }

    return {
      id: data.id,
      fileName: data.file_name,
      mimeType: data.mime_type,
      storagePath: data.storage_path,
      publicUrl: data.public_url,
      screenshotType: data.screenshot_type,
      extractionEngine: data.extraction_engine,
      rawText: data.raw_text ?? "",
      extractedPayload: data.extracted_payload ?? {},
      confirmed: data.confirmed,
      createdAt: data.created_at,
    };
  }

  // Local server disk storage when Supabase credentials are not yet configured
  let publicUrl: string;
  const localFileName = `${Date.now()}-${id}${ext}`;

  if (IS_VERCEL) {
    // On Vercel serverless, /var/task/public is read-only; store data URL until Supabase Storage is configured
    publicUrl = `data:${params.mimeType};base64,${params.buffer.toString("base64")}`;
  } else {
    await fs.mkdir(LOCAL_UPLOAD_DIR, { recursive: true });
    const localFilePath = path.join(LOCAL_UPLOAD_DIR, localFileName);
    await fs.writeFile(localFilePath, params.buffer);
    publicUrl = `/uploads/${localFileName}`;
  }
  const record: UploadedScreenshotRecord = {
    id,
    fileName: params.fileName,
    mimeType: params.mimeType,
    storagePath: localFileName,
    publicUrl,
    screenshotType: params.screenshotType,
    extractionEngine: params.extractionEngine,
    rawText: params.rawText,
    extractedPayload: params.extractedPayload,
    confirmed: false,
    createdAt,
  };

  const store = await readLocalStore();
  store.screenshots.unshift(record);
  await writeLocalStore(store);

  return record;
}

export async function getScreenshotById(
  screenshotId?: string | null
): Promise<UploadedScreenshotRecord | null> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseServerClient();
    let query = supabase.from("uploaded_screenshots").select("*");
    if (screenshotId) {
      query = query.eq("id", screenshotId);
    } else {
      query = query.order("created_at", { ascending: false }).limit(1);
    }

    const { data, error } = await query.maybeSingle();
    if (error || !data) return null;

    return {
      id: data.id,
      fileName: data.file_name,
      mimeType: data.mime_type,
      storagePath: data.storage_path,
      publicUrl: data.public_url,
      screenshotType: data.screenshot_type,
      extractionEngine: data.extraction_engine,
      rawText: data.raw_text ?? "",
      extractedPayload: data.extracted_payload ?? {},
      confirmed: data.confirmed,
      createdAt: data.created_at,
    };
  }

  const store = await readLocalStore();
  if (screenshotId) {
    return store.screenshots.find((s) => s.id === screenshotId) ?? null;
  }
  return store.screenshots[0] ?? null;
}

export async function getScreenshotsByIds(
  screenshotIds: string[]
): Promise<UploadedScreenshotRecord[]> {
  if (screenshotIds.length === 0) return [];

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseServerClient();
    const { data, error } = await supabase
      .from("uploaded_screenshots")
      .select("*")
      .in("id", screenshotIds);

    if (error || !data) return [];

    const byId = new Map<string, UploadedScreenshotRecord>();
    for (const row of data) {
      byId.set(row.id, {
        id: row.id,
        fileName: row.file_name,
        mimeType: row.mime_type,
        storagePath: row.storage_path,
        publicUrl: row.public_url,
        screenshotType: row.screenshot_type,
        extractionEngine: row.extraction_engine,
        rawText: row.raw_text ?? "",
        extractedPayload: row.extracted_payload ?? {},
        confirmed: row.confirmed,
        createdAt: row.created_at,
      });
    }

    return screenshotIds
      .map((id) => byId.get(id))
      .filter((x): x is UploadedScreenshotRecord => Boolean(x));
  }

  const store = await readLocalStore();
  const byId = new Map(store.screenshots.map((s) => [s.id, s]));
  return screenshotIds
    .map((id) => byId.get(id))
    .filter((x): x is UploadedScreenshotRecord => Boolean(x));
}

export async function getStandingsState(): Promise<{
  standings: TeamStanding[];
  recentMatches: MatchRecord[];
  storageMode: "supabase" | "local-server";
  teamLogos: TeamLogoMap;
}> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseServerClient();

    const [{ data: tableRows, error: tableErr }, { data: matchRows, error: matchErr }] =
      await Promise.all([
        supabase
          .from("points_table_entries")
          .select("*")
          .order("points", { ascending: false })
          .order("goal_difference", { ascending: false })
          .order("goals_for", { ascending: false })
          .order("team", { ascending: true }),
        supabase
          .from("match_results")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(20),
      ]);

    if (tableErr) {
      throw new Error(`Failed to fetch points table from Supabase: ${tableErr.message}`);
    }
    if (matchErr) {
      throw new Error(`Failed to fetch match results from Supabase: ${matchErr.message}`);
    }

    const mapped = (tableRows ?? []).map((r) => ({
      id: r.id,
      team: r.team,
      teamNormalized: r.team_normalized,
      P: r.played,
      W: r.won,
      D: r.drawn,
      L: r.lost,
      GF: r.goals_for,
      GA: r.goals_against,
      GD: r.goal_difference,
      Pts: r.points,
      updatedAt: r.updated_at,
    }));

    const standings = sortAndRankStandings(mapped);
    const recentMatches: MatchRecord[] = (matchRows ?? []).map((m) => ({
      id: m.id,
      homeTeam: m.home_team,
      awayTeam: m.away_team,
      homeScore: m.home_score,
      awayScore: m.away_score,
      matchSignature: m.match_signature,
      screenshotId: m.screenshot_id,
      createdAt: m.created_at,
    }));

    return {
      standings,
      recentMatches,
      storageMode: "supabase",
      teamLogos: await getTeamLogos(),
    };
  }

  const store = await readLocalStore();
  return {
    standings: sortAndRankStandings(store.pointsTable),
    recentMatches: store.matches.slice(0, 20),
    storageMode: "local-server",
    teamLogos: store.teamLogos ?? {},
  };
}

/**
 * Replaces the points table from a confirmed Points Table screenshot.
 * Does not invent missing match results.
 */
export async function confirmPointsTableExtraction(params: {
  screenshotId?: string;
  rows: ExtractedTableRow[];
}): Promise<TeamStanding[]> {
  const sortedStandings = buildTableFromExtractedRows(params.rows);

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseServerClient();

    // Prevent double-confirmation of the same screenshot
    if (params.screenshotId) {
      const { data: shot } = await supabase
        .from("uploaded_screenshots")
        .select("confirmed")
        .eq("id", params.screenshotId)
        .maybeSingle();

      if (shot?.confirmed) {
        throw new Error(
          "This screenshot has already been confirmed and applied to the points table."
        );
      }
    }

    // Clear existing points_table_entries and insert the newly extracted initial table
    const { error: delError } = await supabase
      .from("points_table_entries")
      .delete()
      .neq("team_normalized", "__never__");

    if (delError) {
      throw new Error(`Failed to reset existing points table: ${delError.message}`);
    }

    if (sortedStandings.length > 0) {
      const payload = sortedStandings.map((row) => ({
        team: row.team,
        team_normalized: row.teamNormalized,
        played: row.P,
        won: row.W,
        drawn: row.D,
        lost: row.L,
        goals_for: row.GF,
        goals_against: row.GA,
        goal_difference: row.GD,
        points: row.Pts,
        updated_at: new Date().toISOString(),
      }));

      const { error: insError } = await supabase
        .from("points_table_entries")
        .insert(payload);

      if (insError) {
        throw new Error(`Failed to save points table entries: ${insError.message}`);
      }
    }

    if (params.screenshotId) {
      await supabase
        .from("uploaded_screenshots")
        .update({
          confirmed: true,
          screenshot_type: "points_table",
          extracted_payload: { tableRows: params.rows },
        })
        .eq("id", params.screenshotId);
    }

    return sortedStandings;
  }

  // Local server store
  const store = await readLocalStore();
  if (params.screenshotId) {
    const shot = store.screenshots.find((s) => s.id === params.screenshotId);
    if (shot?.confirmed) {
      throw new Error(
        "This screenshot has already been confirmed and applied to the points table."
      );
    }
    if (shot) {
      shot.confirmed = true;
      shot.screenshotType = "points_table";
      shot.extractedPayload = { tableRows: params.rows };
    }
  }

  store.pointsTable = sortedStandings;
  await writeLocalStore(store);
  return sortedStandings;
}

/**
 * Applies a confirmed match result to the existing points table.
 * Prevents accidentally counting the same match twice!
 */
export async function confirmMatchResultExtraction(params: {
  screenshotId?: string;
  homeTeam: string;
  awayTeam: string;
  homeScore: number;
  awayScore: number;
}): Promise<{ standings: TeamStanding[]; match: MatchRecord }> {
  const matchSignature = createMatchSignature({
    homeTeam: params.homeTeam,
    awayTeam: params.awayTeam,
    homeScore: params.homeScore,
    awayScore: params.awayScore,
  });

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseServerClient();

    // 1. Check if this screenshot was already confirmed
    if (params.screenshotId) {
      const { data: shot } = await supabase
        .from("uploaded_screenshots")
        .select("confirmed")
        .eq("id", params.screenshotId)
        .maybeSingle();

      if (shot?.confirmed) {
        throw new Error(
          "Duplicate match prevented: This match screenshot has already been confirmed and added to the table."
        );
      }
    }

    // 2. Check Home & Away (1st Leg / 2nd Leg) duplicate rule
    const { standings: currentStandings, recentMatches } =
      await getStandingsState();
    const legError = checkHomeAwayDuplicate(recentMatches, {
      homeTeam: params.homeTeam,
      awayTeam: params.awayTeam,
    });
    if (legError) {
      throw new Error(legError);
    }

    // 3. Compute updated standings
    const updatedStandings = applyMatchResultToTable(currentStandings, {
      homeTeam: params.homeTeam,
      awayTeam: params.awayTeam,
      homeScore: params.homeScore,
      awayScore: params.awayScore,
    });

    // 4. Upsert updated rows into points_table_entries
    const payload = updatedStandings.map((row) => ({
      team: row.team,
      team_normalized: row.teamNormalized,
      played: row.P,
      won: row.W,
      drawn: row.D,
      lost: row.L,
      goals_for: row.GF,
      goals_against: row.GA,
      goal_difference: row.GD,
      points: row.Pts,
      updated_at: new Date().toISOString(),
    }));

    const { error: upsertErr } = await supabase
      .from("points_table_entries")
      .upsert(payload, { onConflict: "team_normalized" });

    if (upsertErr) {
      throw new Error(`Failed to update points table in Supabase: ${upsertErr.message}`);
    }

    // 5. Record match result so it cannot be counted twice
    const { data: insertedMatch, error: matchErr } = await supabase
      .from("match_results")
      .insert({
        home_team: params.homeTeam.trim(),
        away_team: params.awayTeam.trim(),
        home_score: params.homeScore,
        away_score: params.awayScore,
        match_signature: matchSignature,
        screenshot_id: params.screenshotId || null,
      })
      .select()
      .single();

    if (matchErr) {
      throw new Error(`Failed to record match result: ${matchErr.message}`);
    }

    if (params.screenshotId) {
      await supabase
        .from("uploaded_screenshots")
        .update({
          confirmed: true,
          screenshot_type: "match_result",
          extracted_payload: {
            matchData: {
              homeTeam: params.homeTeam.trim(),
              awayTeam: params.awayTeam.trim(),
              homeScore: params.homeScore,
              awayScore: params.awayScore,
            },
          },
        })
        .eq("id", params.screenshotId);
    }

    return {
      standings: updatedStandings,
      match: {
        id: insertedMatch.id,
        homeTeam: insertedMatch.home_team,
        awayTeam: insertedMatch.away_team,
        homeScore: insertedMatch.home_score,
        awayScore: insertedMatch.away_score,
        matchSignature: insertedMatch.match_signature,
        screenshotId: insertedMatch.screenshot_id,
        createdAt: insertedMatch.created_at,
      },
    };
  }

  // Local server store
  const store = await readLocalStore();

  if (params.screenshotId) {
    const shot = store.screenshots.find((s) => s.id === params.screenshotId);
    if (shot?.confirmed) {
      throw new Error(
        "Duplicate match prevented: This match screenshot has already been confirmed and added to the table."
      );
    }
  }

  const legError = checkHomeAwayDuplicate(store.matches, {
    homeTeam: params.homeTeam,
    awayTeam: params.awayTeam,
  });
  if (legError) {
    throw new Error(legError);
  }

  const updatedStandings = applyMatchResultToTable(store.pointsTable, {
    homeTeam: params.homeTeam,
    awayTeam: params.awayTeam,
    homeScore: params.homeScore,
    awayScore: params.awayScore,
  });

  const newMatch: MatchRecord = {
    id: randomUUID(),
    homeTeam: params.homeTeam.trim(),
    awayTeam: params.awayTeam.trim(),
    homeScore: params.homeScore,
    awayScore: params.awayScore,
    matchSignature,
    screenshotId: params.screenshotId ?? null,
    createdAt: new Date().toISOString(),
  };

  store.pointsTable = updatedStandings;
  store.matches.unshift(newMatch);

  if (params.screenshotId) {
    const shot = store.screenshots.find((s) => s.id === params.screenshotId);
    if (shot) {
      shot.confirmed = true;
      shot.screenshotType = "match_result";
      shot.extractedPayload = {
        matchData: {
          homeTeam: params.homeTeam.trim(),
          awayTeam: params.awayTeam.trim(),
          homeScore: params.homeScore,
          awayScore: params.awayScore,
        },
      };
    }
  }

  await writeLocalStore(store);

  return {
    standings: updatedStandings,
    match: newMatch,
  };
}

/**
 * Edits an existing recorded match (by matchId or screenshotId), reverses its old stats,
 * enforces Home & Away (1st Leg / 2nd Leg) duplicate prevention, and applies the new stats.
 */
export async function updateMatchEntry(params: {
  matchId?: string;
  screenshotId?: string;
  homeTeam: string;
  awayTeam: string;
  homeScore: number;
  awayScore: number;
}): Promise<{
  standings: TeamStanding[];
  recentMatches: MatchRecord[];
  match: MatchRecord;
}> {
  const newSignature = createMatchSignature({
    homeTeam: params.homeTeam,
    awayTeam: params.awayTeam,
    homeScore: params.homeScore,
    awayScore: params.awayScore,
  });

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseServerClient();
    let query = supabase.from("match_results").select("*");
    if (params.matchId) {
      query = query.eq("id", params.matchId);
    } else if (params.screenshotId) {
      query = query.eq("screenshot_id", params.screenshotId);
    } else {
      throw new Error("matchId or screenshotId is required to edit a match.");
    }

    const { data: oldMatch, error: findErr } = await query.maybeSingle();
    if (findErr || !oldMatch) {
      throw new Error("Match record not found for editing.");
    }

    const { standings: currentStandings, recentMatches } =
      await getStandingsState();

    const legError = checkHomeAwayDuplicate(
      recentMatches,
      {
        homeTeam: params.homeTeam,
        awayTeam: params.awayTeam,
      },
      oldMatch.id
    );
    if (legError) {
      throw new Error(legError);
    }

    const afterUndo = reverseMatchResultFromTable(currentStandings, {
      homeTeam: oldMatch.home_team,
      awayTeam: oldMatch.away_team,
      homeScore: oldMatch.home_score,
      awayScore: oldMatch.away_score,
    });

    const updatedStandings = applyMatchResultToTable(afterUndo, {
      homeTeam: params.homeTeam,
      awayTeam: params.awayTeam,
      homeScore: params.homeScore,
      awayScore: params.awayScore,
    });

    const { data: updatedMatchRow, error: updErr } = await supabase
      .from("match_results")
      .update({
        home_team: params.homeTeam.trim(),
        away_team: params.awayTeam.trim(),
        home_score: params.homeScore,
        away_score: params.awayScore,
        match_signature: newSignature,
      })
      .eq("id", oldMatch.id)
      .select()
      .single();

    if (updErr) {
      throw new Error(`Failed to update match: ${updErr.message}`);
    }

    await supabase
      .from("points_table_entries")
      .delete()
      .neq("team_normalized", "__never__");

    if (updatedStandings.length > 0) {
      await supabase.from("points_table_entries").insert(
        updatedStandings.map((row) => ({
          team: row.team,
          team_normalized: row.teamNormalized,
          played: row.P,
          won: row.W,
          drawn: row.D,
          lost: row.L,
          goals_for: row.GF,
          goals_against: row.GA,
          goal_difference: row.GD,
          points: row.Pts,
          updated_at: new Date().toISOString(),
        }))
      );
    }

    const freshState = await getStandingsState();
    return {
      standings: updatedStandings,
      recentMatches: freshState.recentMatches,
      match: {
        id: updatedMatchRow.id,
        homeTeam: updatedMatchRow.home_team,
        awayTeam: updatedMatchRow.away_team,
        homeScore: updatedMatchRow.home_score,
        awayScore: updatedMatchRow.away_score,
        matchSignature: updatedMatchRow.match_signature,
        screenshotId: updatedMatchRow.screenshot_id,
        createdAt: updatedMatchRow.created_at,
      },
    };
  }

  const store = await readLocalStore();
  const idx = store.matches.findIndex((m) =>
    params.matchId
      ? m.id === params.matchId
      : Boolean(params.screenshotId && m.screenshotId === params.screenshotId)
  );

  if (idx === -1) {
    throw new Error("Match record not found for editing.");
  }

  const oldMatch = store.matches[idx];
  const legError = checkHomeAwayDuplicate(
    store.matches,
    {
      homeTeam: params.homeTeam,
      awayTeam: params.awayTeam,
    },
    oldMatch.id
  );
  if (legError) {
    throw new Error(legError);
  }

  const afterUndo = reverseMatchResultFromTable(store.pointsTable, {
    homeTeam: oldMatch.homeTeam,
    awayTeam: oldMatch.awayTeam,
    homeScore: oldMatch.homeScore,
    awayScore: oldMatch.awayScore,
  });

  const updatedStandings = applyMatchResultToTable(afterUndo, {
    homeTeam: params.homeTeam,
    awayTeam: params.awayTeam,
    homeScore: params.homeScore,
    awayScore: params.awayScore,
  });

  const updatedMatch: MatchRecord = {
    ...oldMatch,
    homeTeam: params.homeTeam.trim(),
    awayTeam: params.awayTeam.trim(),
    homeScore: params.homeScore,
    awayScore: params.awayScore,
    matchSignature: newSignature,
  };

  store.matches[idx] = updatedMatch;
  store.pointsTable = updatedStandings;

  if (updatedMatch.screenshotId) {
    const shot = store.screenshots.find(
      (s) => s.id === updatedMatch.screenshotId
    );
    if (shot) {
      shot.extractedPayload = {
        ...shot.extractedPayload,
        matchData: {
          homeTeam: updatedMatch.homeTeam,
          awayTeam: updatedMatch.awayTeam,
          homeScore: updatedMatch.homeScore,
          awayScore: updatedMatch.awayScore,
        },
      };
    }
  }

  await writeLocalStore(store);

  return {
    standings: store.pointsTable,
    recentMatches: store.matches.slice(0, 20),
    match: updatedMatch,
  };
}

/**
 * Edits a single team row directly in the Points Table and re-sorts standings.
 */
export async function updateTeamStandingRow(params: {
  originalTeamNormalized: string;
  team: string;
  W: number;
  D: number;
  L: number;
  GF: number;
  GA: number;
}): Promise<{
  standings: TeamStanding[];
  recentMatches: MatchRecord[];
}> {
  const origNorm = normalizeTeamName(params.originalTeamNormalized);
  const newNorm = normalizeTeamName(params.team);
  if (!newNorm) {
    throw new Error("Team name cannot be empty.");
  }

  const updatedRow = computeRowStats({
    team: params.team,
    W: params.W,
    D: params.D,
    L: params.L,
    GF: params.GF,
    GA: params.GA,
  });

  // Carry the team's logo over when the team is renamed
  if (origNorm && origNorm !== newNorm) {
    const logos = await getTeamLogos();
    if (logos[origNorm] && !logos[newNorm]) {
      await saveTeamLogos({
        [params.team]: logos[origNorm],
        [origNorm]: null,
      });
    }
  }

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseServerClient();
    const { standings: currentStandings } = await getStandingsState();

    const conflict = currentStandings.find(
      (r) => r.teamNormalized === newNorm && r.teamNormalized !== origNorm
    );
    if (conflict) {
      throw new Error(`Another team named "${params.team.trim()}" already exists.`);
    }

    await supabase
      .from("points_table_entries")
      .delete()
      .eq("team_normalized", origNorm);

    await supabase.from("points_table_entries").upsert(
      {
        team: updatedRow.team,
        team_normalized: updatedRow.teamNormalized,
        played: updatedRow.P,
        won: updatedRow.W,
        drawn: updatedRow.D,
        lost: updatedRow.L,
        goals_for: updatedRow.GF,
        goals_against: updatedRow.GA,
        goal_difference: updatedRow.GD,
        points: updatedRow.Pts,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "team_normalized" }
    );

    const state = await getStandingsState();
    return {
      standings: state.standings,
      recentMatches: state.recentMatches,
    };
  }

  const store = await readLocalStore();
  const conflict = store.pointsTable.find(
    (r) => normalizeTeamName(r.team) === newNorm && normalizeTeamName(r.team) !== origNorm
  );
  if (conflict) {
    throw new Error(`Another team named "${params.team.trim()}" already exists.`);
  }

  const nextRows = store.pointsTable.map((r) =>
    normalizeTeamName(r.team) === origNorm ? updatedRow : r
  );
  store.pointsTable = sortAndRankStandings(nextRows);
  await writeLocalStore(store);

  return {
    standings: store.pointsTable,
    recentMatches: store.matches.slice(0, 20),
  };
}

/**
 * Deletes a single recorded match by ID and reverses its points/goals from the Points Table.
 */
export async function deleteMatchById(matchId: string): Promise<{
  standings: TeamStanding[];
  recentMatches: MatchRecord[];
}> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseServerClient();

    const { data: matchRow, error: findErr } = await supabase
      .from("match_results")
      .select("*")
      .eq("id", matchId)
      .maybeSingle();

    if (findErr || !matchRow) {
      throw new Error("Match record not found.");
    }

    const { standings: currentStandings } = await getStandingsState();
    const updatedStandings = reverseMatchResultFromTable(currentStandings, {
      homeTeam: matchRow.home_team,
      awayTeam: matchRow.away_team,
      homeScore: matchRow.home_score,
      awayScore: matchRow.away_score,
    });

    await supabase.from("match_results").delete().eq("id", matchId);

    if (matchRow.screenshot_id) {
      await supabase
        .from("uploaded_screenshots")
        .update({ confirmed: false })
        .eq("id", matchRow.screenshot_id);
    }

    await supabase
      .from("points_table_entries")
      .delete()
      .neq("team_normalized", "__never__");

    if (updatedStandings.length > 0) {
      await supabase.from("points_table_entries").insert(
        updatedStandings.map((row) => ({
          team: row.team,
          team_normalized: row.teamNormalized,
          played: row.P,
          won: row.W,
          drawn: row.D,
          lost: row.L,
          goals_for: row.GF,
          goals_against: row.GA,
          goal_difference: row.GD,
          points: row.Pts,
          updated_at: new Date().toISOString(),
        }))
      );
    }

    const { recentMatches } = await getStandingsState();
    return { standings: updatedStandings, recentMatches };
  }

  const store = await readLocalStore();
  const targetMatch = store.matches.find((m) => m.id === matchId);
  if (!targetMatch) {
    throw new Error("Match record not found.");
  }

  store.pointsTable = reverseMatchResultFromTable(store.pointsTable, {
    homeTeam: targetMatch.homeTeam,
    awayTeam: targetMatch.awayTeam,
    homeScore: targetMatch.homeScore,
    awayScore: targetMatch.awayScore,
  });

  store.matches = store.matches.filter((m) => m.id !== matchId);

  if (targetMatch.screenshotId) {
    const shot = store.screenshots.find(
      (s) => s.id === targetMatch.screenshotId
    );
    if (shot) shot.confirmed = false;
  }

  await writeLocalStore(store);
  return {
    standings: store.pointsTable,
    recentMatches: store.matches.slice(0, 20),
  };
}

/**
 * Deletes a single team row from the Points Table (and any matches involving that team).
 */
export async function deleteTeamFromTable(teamNameOrNormalized: string): Promise<{
  standings: TeamStanding[];
  recentMatches: MatchRecord[];
}> {
  const norm = normalizeTeamName(teamNameOrNormalized);
  if (!norm) {
    throw new Error("Team name is required to delete a team entry.");
  }

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseServerClient();

    await supabase
      .from("points_table_entries")
      .delete()
      .eq("team_normalized", norm);

    const state = await getStandingsState();
    return {
      standings: state.standings,
      recentMatches: state.recentMatches,
    };
  }

  const store = await readLocalStore();
  store.pointsTable = sortAndRankStandings(
    store.pointsTable.filter((r) => normalizeTeamName(r.team) !== norm)
  );
  store.matches = store.matches.filter(
    (m) =>
      normalizeTeamName(m.homeTeam) !== norm &&
      normalizeTeamName(m.awayTeam) !== norm
  );
  await writeLocalStore(store);

  return {
    standings: store.pointsTable,
    recentMatches: store.matches.slice(0, 20),
  };
}

/**
 * Resets the points table and recorded matches (helpful for starting a fresh table).
 */
export async function resetAllTableData(): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseServerClient();
    await supabase
      .from("match_results")
      .delete()
      .neq("match_signature", "__never__");
    await supabase
      .from("points_table_entries")
      .delete()
      .neq("team_normalized", "__never__");
    return;
  }

  const store = await readLocalStore();
  store.pointsTable = [];
  store.matches = [];
  await writeLocalStore(store);
}

function getSafeExtension(fileName: string, mimeType: string): string {
  const fromMime: Record<string, string> = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
  };
  if (fromMime[mimeType]) return fromMime[mimeType];
  const ext = path.extname(fileName).toLowerCase();
  if ([".jpg", ".jpeg", ".png", ".webp"].includes(ext)) return ext;
  return ".png";
}
