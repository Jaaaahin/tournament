import type { ExtractedMatchData, ExtractedTableRow, TeamStanding } from "./types.ts";

/**
 * Normalizes a team name for consistent lookup and duplicate prevention.
 */
export function normalizeTeamName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Computes canonical P, GD, and Pts according to the football rules:
 * - Win = 3 points
 * - Draw = 1 point
 * - Loss = 0 points
 * - GD = GF minus GA
 * - P = W + D + L
 */
export function computeRowStats(input: {
  id?: string;
  team: string;
  W: number;
  D: number;
  L: number;
  GF: number;
  GA: number;
  updatedAt?: string;
}): Omit<TeamStanding, "pos"> {
  const cleanTeam = input.team.trim().replace(/\s+/g, " ");
  const W = Math.max(0, Math.trunc(Number(input.W) || 0));
  const D = Math.max(0, Math.trunc(Number(input.D) || 0));
  const L = Math.max(0, Math.trunc(Number(input.L) || 0));
  const GF = Math.max(0, Math.trunc(Number(input.GF) || 0));
  const GA = Math.max(0, Math.trunc(Number(input.GA) || 0));

  const P = W + D + L;
  const GD = GF - GA;
  const Pts = W * 3 + D * 1;

  return {
    id: input.id,
    team: cleanTeam,
    teamNormalized: normalizeTeamName(cleanTeam),
    P,
    W,
    D,
    L,
    GF,
    GA,
    GD,
    Pts,
    updatedAt: input.updatedAt ?? new Date().toISOString(),
  };
}

/**
 * Sorts teams by:
 * 1. Points, highest first
 * 2. Goal difference, highest first
 * 3. Goals scored (GF), highest first
 * 4. Alphabetical team name (deterministic tie-breaker)
 * And assigns 1-based `pos`.
 */
export function sortAndRankStandings(
  rows: Array<Omit<TeamStanding, "pos"> | TeamStanding>
): TeamStanding[] {
  const recalculated = rows.map((row) =>
    computeRowStats({
      id: row.id,
      team: row.team,
      W: row.W,
      D: row.D,
      L: row.L,
      GF: row.GF,
      GA: row.GA,
      updatedAt: row.updatedAt,
    })
  );

  recalculated.sort((a, b) => {
    if (b.Pts !== a.Pts) return b.Pts - a.Pts;
    if (b.GD !== a.GD) return b.GD - a.GD;
    if (b.GF !== a.GF) return b.GF - a.GF;
    return a.team.localeCompare(b.team);
  });

  return recalculated.map((row, idx) => ({
    ...row,
    pos: idx + 1,
  }));
}

/**
 * Builds a complete sorted points table from extracted points table rows.
 * Does not invent missing match results.
 */
export function buildTableFromExtractedRows(
  extractedRows: ExtractedTableRow[]
): TeamStanding[] {
  const byTeam = new Map<string, Omit<TeamStanding, "pos">>();

  for (const row of extractedRows) {
    const cleanTeam = (row.team ?? "").trim();
    if (!cleanTeam) continue;

    const stats = computeRowStats({
      team: cleanTeam,
      W: Number(row.W ?? 0),
      D: Number(row.D ?? 0),
      L: Number(row.L ?? 0),
      GF: Number(row.GF ?? 0),
      GA: Number(row.GA ?? 0),
    });

    byTeam.set(stats.teamNormalized, stats);
  }

  return sortAndRankStandings(Array.from(byTeam.values()));
}

/**
 * Applies a single confirmed match result to an existing points table and returns the updated sorted standings.
 */
export function applyMatchResultToTable(
  currentTable: TeamStanding[],
  match: {
    homeTeam: string;
    awayTeam: string;
    homeScore: number;
    awayScore: number;
  }
): TeamStanding[] {
  const homeNorm = normalizeTeamName(match.homeTeam);
  const awayNorm = normalizeTeamName(match.awayTeam);

  if (!homeNorm || !awayNorm) {
    throw new Error("Both team names are required.");
  }
  if (homeNorm === awayNorm) {
    throw new Error("Home team and Away team cannot be the same team.");
  }
  if (
    !Number.isInteger(match.homeScore) ||
    match.homeScore < 0 ||
    !Number.isInteger(match.awayScore) ||
    match.awayScore < 0
  ) {
    throw new Error("Match scores must be non-negative integers.");
  }

  const map = new Map<string, Omit<TeamStanding, "pos">>();
  for (const row of currentTable) {
    const normalized = normalizeTeamName(row.team);
    map.set(normalized, { ...row, teamNormalized: normalized });
  }

  const existingHome = map.get(homeNorm) ?? {
    team: match.homeTeam.trim(),
    teamNormalized: homeNorm,
    P: 0,
    W: 0,
    D: 0,
    L: 0,
    GF: 0,
    GA: 0,
    GD: 0,
    Pts: 0,
  };

  const existingAway = map.get(awayNorm) ?? {
    team: match.awayTeam.trim(),
    teamNormalized: awayNorm,
    P: 0,
    W: 0,
    D: 0,
    L: 0,
    GF: 0,
    GA: 0,
    GD: 0,
    Pts: 0,
  };

  const homeWon = match.homeScore > match.awayScore ? 1 : 0;
  const awayWon = match.awayScore > match.homeScore ? 1 : 0;
  const isDraw = match.homeScore === match.awayScore ? 1 : 0;

  const updatedHome = computeRowStats({
    id: existingHome.id,
    team: existingHome.team,
    W: existingHome.W + homeWon,
    D: existingHome.D + isDraw,
    L: existingHome.L + awayWon,
    GF: existingHome.GF + match.homeScore,
    GA: existingHome.GA + match.awayScore,
  });

  const updatedAway = computeRowStats({
    id: existingAway.id,
    team: existingAway.team,
    W: existingAway.W + awayWon,
    D: existingAway.D + isDraw,
    L: existingAway.L + homeWon,
    GF: existingAway.GF + match.awayScore,
    GA: existingAway.GA + match.homeScore,
  });

  map.set(homeNorm, updatedHome);
  map.set(awayNorm, updatedAway);

  return sortAndRankStandings(Array.from(map.values()));
}

/**
 * Reverses (undoes) a previously recorded match result from the points table.
 * If a team's Played (P) drops to 0 after removing the match, that team is removed from the table.
 */
export function reverseMatchResultFromTable(
  currentTable: TeamStanding[],
  match: {
    homeTeam: string;
    awayTeam: string;
    homeScore: number;
    awayScore: number;
  }
): TeamStanding[] {
  const homeNorm = normalizeTeamName(match.homeTeam);
  const awayNorm = normalizeTeamName(match.awayTeam);

  const homeWon = match.homeScore > match.awayScore ? 1 : 0;
  const awayWon = match.awayScore > match.homeScore ? 1 : 0;
  const isDraw = match.homeScore === match.awayScore ? 1 : 0;

  const remaining: Array<Omit<TeamStanding, "pos">> = [];

  for (const row of currentTable) {
    const norm = normalizeTeamName(row.team);
    if (norm === homeNorm) {
      const updated = computeRowStats({
        id: row.id,
        team: row.team,
        W: Math.max(0, row.W - homeWon),
        D: Math.max(0, row.D - isDraw),
        L: Math.max(0, row.L - awayWon),
        GF: Math.max(0, row.GF - match.homeScore),
        GA: Math.max(0, row.GA - match.awayScore),
      });
      if (updated.P > 0 || updated.GF > 0 || updated.GA > 0) {
        remaining.push(updated);
      }
    } else if (norm === awayNorm) {
      const updated = computeRowStats({
        id: row.id,
        team: row.team,
        W: Math.max(0, row.W - awayWon),
        D: Math.max(0, row.D - isDraw),
        L: Math.max(0, row.L - homeWon),
        GF: Math.max(0, row.GF - match.awayScore),
        GA: Math.max(0, row.GA - match.homeScore),
      });
      if (updated.P > 0 || updated.GF > 0 || updated.GA > 0) {
        remaining.push(updated);
      }
    } else {
      remaining.push(row);
    }
  }

  return sortAndRankStandings(remaining);
}

/**
 * Generates a canonical directed fixture signature (Home vs Away leg)
 * so each Home-and-Away leg can only be recorded once.
 */
export function createMatchSignature(match: {
  homeTeam: string;
  awayTeam: string;
  homeScore?: number;
  awayScore?: number;
}): string {
  const hTeam = normalizeTeamName(match.homeTeam);
  const aTeam = normalizeTeamName(match.awayTeam);
  return `${hTeam}__vs__${aTeam}`;
}

/**
 * Validates 1st Leg (Home vs Away) and 2nd Leg (Away vs Home) duplicate rules:
 * - Each directed fixture (Team A [Home] vs Team B [Away]) can only be played ONCE.
 * - The reverse fixture (Team B [Home] vs Team A [Away]) is allowed ONCE as the 2nd Leg.
 * - At most 2 matches total (1st Leg + 2nd Leg) can exist between any pair of teams.
 */
export function checkHomeAwayDuplicate(
  existingMatches: Array<{
    id?: string;
    homeTeam: string;
    awayTeam: string;
    homeScore: number;
    awayScore: number;
  }>,
  candidate: {
    homeTeam: string;
    awayTeam: string;
  },
  excludeMatchId?: string
): string | null {
  const hNorm = normalizeTeamName(candidate.homeTeam);
  const aNorm = normalizeTeamName(candidate.awayTeam);

  const pairMatches = existingMatches.filter((m) => {
    if (excludeMatchId && m.id === excludeMatchId) return false;
    const mh = normalizeTeamName(m.homeTeam);
    const ma = normalizeTeamName(m.awayTeam);
    return (
      (mh === hNorm && ma === aNorm) || (mh === aNorm && ma === hNorm)
    );
  });

  const sameHomeAwayLeg = pairMatches.find(
    (m) =>
      normalizeTeamName(m.homeTeam) === hNorm &&
      normalizeTeamName(m.awayTeam) === aNorm
  );

  if (pairMatches.length >= 2) {
    return `Duplicate match prevented: Both 1st Leg and 2nd Leg between "${candidate.homeTeam.trim()}" and "${candidate.awayTeam.trim()}" have already been recorded. Use the Edit button on the Points Table page if you need to correct a score.`;
  }

  if (sameHomeAwayLeg) {
    return `Duplicate Home/Away leg prevented: "${candidate.homeTeam.trim()} (Home) vs ${candidate.awayTeam.trim()} (Away)" was already recorded (${sameHomeAwayLeg.homeScore} - ${sameHomeAwayLeg.awayScore}). If this is the 2nd Leg, click "Swap Home ⇄ Away" so "${candidate.awayTeam.trim()}" is Home, or Edit the existing match on the Points Table page.`;
  }

  return null;
}

/**
 * Validates extracted match data before saving.
 */
export function validateMatchData(data?: ExtractedMatchData): string[] {
  const issues: string[] = [];
  if (!data) {
    issues.push("Match data is missing.");
    return issues;
  }
  if (!data.homeTeam || !data.homeTeam.trim()) {
    issues.push("Home team name is missing or unreadable.");
  }
  if (!data.awayTeam || !data.awayTeam.trim()) {
    issues.push("Away team name is missing or unreadable.");
  }
  if (
    data.homeTeam &&
    data.awayTeam &&
    normalizeTeamName(data.homeTeam) === normalizeTeamName(data.awayTeam)
  ) {
    issues.push("Home team and Away team must be different.");
  }
  const isValidScore = (score: unknown): boolean => {
    if (score === null || score === undefined) return false;
    if (typeof score === "string" && score.trim() === "") return false;
    const num = Number(score);
    return Number.isInteger(num) && num >= 0;
  };

  if (!isValidScore(data.homeScore)) {
    issues.push("Home team score is missing or invalid.");
  }
  if (!isValidScore(data.awayScore)) {
    issues.push("Away team score is missing or invalid.");
  }
  return issues;
}

/**
 * Validates extracted points table rows before saving.
 */
export function validateTableRows(rows?: ExtractedTableRow[]): string[] {
  const issues: string[] = [];
  if (!rows || rows.length === 0) {
    issues.push("At least one team row is required in the points table.");
    return issues;
  }

  const seen = new Set<string>();
  rows.forEach((row, index) => {
    const rowLabel = `Row ${index + 1}`;
    if (!row.team || !row.team.trim()) {
      issues.push(`${rowLabel}: Team name is missing or unreadable.`);
    } else {
      const norm = normalizeTeamName(row.team);
      if (seen.has(norm)) {
        issues.push(`${rowLabel}: Duplicate team name "${row.team.trim()}".`);
      }
      seen.add(norm);
    }

    const numericFields: Array<keyof Pick<ExtractedTableRow, "W" | "D" | "L" | "GF" | "GA">> = [
      "W",
      "D",
      "L",
      "GF",
      "GA",
    ];
    for (const field of numericFields) {
      const val = row[field];
      if (val === null || val === undefined || Number.isNaN(Number(val)) || Number(val) < 0) {
        issues.push(`${rowLabel} (${row.team || "Unknown"}): ${field} is unclear or invalid.`);
      }
    }
  });

  return issues;
}
