export const BLUNDERSLIGA_SHEET_ID =
  "1OQT5HwKkS6ubjQaESeZTEq4KZavHuFkOkErsKcYWHSQ";
export const BLUNDERSLIGA_SHEET_GID = "1666454523";
export const BLUNDERSLIGA_SHEET_VIEW_URL = `https://docs.google.com/spreadsheets/d/${BLUNDERSLIGA_SHEET_ID}/edit#gid=${BLUNDERSLIGA_SHEET_GID}`;
export const BLUNDERSLIGA_SHEET_CSV_URL = `https://docs.google.com/spreadsheets/d/${BLUNDERSLIGA_SHEET_ID}/export?format=csv&gid=${BLUNDERSLIGA_SHEET_GID}`;

export type SheetPosition = "GK" | "DEF" | "MID" | "FWD";

export interface SheetSquadPlayer {
  id: string;
  name: string;
  position: SheetPosition;
  price: number;
  /** Release clause buyout = 150% of purchase price (credited to selling manager) */
  releaseClause: number;
  /** Self-release refund = Base 20M; remainder is loss */
  selfReleaseRefund: number;
  /** Loss incurred if the manager self-releases the player */
  selfReleaseLoss: number;
  team: string;
  isLoan: boolean;
}

export interface SheetTeamSquad {
  id: string;
  team: string;
  players: SheetSquadPlayer[];
  totalSpent: number;
  balance: number;
  playerCount: number;
  countsByPosition: Record<SheetPosition, number>;
}

export interface SheetSquadsPayload {
  sheetUrl: string;
  fetchedAt: string;
  teams: SheetTeamSquad[];
  allPlayers: SheetSquadPlayer[];
}

const VALID_POSITIONS = new Set<string>(["GK", "DEF", "MID", "FWD"]);

/**
 * RFC-4180 compliant CSV parser supporting quoted commas & newlines.
 */
function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    if (inQuotes) {
      if (ch === '"') {
        if (csvText[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      currentRow.push(field);
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && csvText[i + 1] === "\n") i++;
      currentRow.push(field);
      rows.push(currentRow);
      currentRow = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || currentRow.length > 0) {
    currentRow.push(field);
    rows.push(currentRow);
  }
  return rows;
}

function parseNumericCell(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/[^0-9.-]/g, "");
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? Math.round(n) : null;
}

function isFormulaErrorOrNoise(val: string): boolean {
  const t = val.trim();
  if (!t) return true;
  if (/^#(REF|DIV\/0|VALUE|NAME|N\/A)!?$/i.test(t)) return true;
  if (/^@dropdown$/i.test(t)) return true;
  if (/^(TOTAL SPENT|BALANCE|Player No\.?|Budget Per Head|Sum\()/i.test(t)) {
    return true;
  }
  return false;
}

/**
 * Parses the Blundersliga multi-block horizontal auction Google Sheet CSV into structured team squads.
 * Each team occupies a 5-column block: [slotNum?, posCol, nameCol, priceCol, spacer]
 * with team name headers appearing on section header rows (e.g. Row 1 and Row 68).
 */
export function parseBlundersligaSheetCsv(csvText: string): SheetSquadsPayload {
  const grid = parseCsvRows(csvText);

  // Discover horizontal team header bands dynamically:
  // A team column starts at `nameCol` when `posCol = nameCol - 1` has GK/DEF/MID/FWD rows below it.
  // In the sheet layout, blocks are spaced every 5 columns: nameCols = [3, 8, 13, 18, 23, 28].
  const blockNameCols = [3, 8, 13, 18, 23, 28];

  // Find section header rows: rows that have at least 2 valid team names in blockNameCols
  // where their adjacent posCol (c - 1) is NOT a position marker (GK/DEF/MID/FWD) and priceCol (c + 1)
  // is not a player auction price (>= 10), followed within 5 rows by GK rows.
  const sectionStarts: number[] = [];
  for (let r = 0; r < grid.length; r++) {
    const row = grid[r];
    let nameCount = 0;
    let hasAnyPosMarkerOnThisRow = false;
    for (const c of blockNameCols) {
      const posHere = (row[c - 1] ?? "").trim().toUpperCase();
      if (VALID_POSITIONS.has(posHere)) {
        hasAnyPosMarkerOnThisRow = true;
        break;
      }
      const val = (row[c] ?? "").trim();
      const priceHere = parseNumericCell(row[c + 1]);
      if (
        val.length >= 2 &&
        !isFormulaErrorOrNoise(val) &&
        !VALID_POSITIONS.has(val.toUpperCase()) &&
        !/^\d+$/.test(val) &&
        (priceHere === null || priceHere < 10)
      ) {
        nameCount++;
      }
    }
    if (!hasAnyPosMarkerOnThisRow && nameCount >= 2) {
      // Confirm next few rows contain GK markers in posCols (c - 1)
      let gkMarkers = 0;
      for (let rr = r + 1; rr <= Math.min(grid.length - 1, r + 5); rr++) {
        for (const c of blockNameCols) {
          const p = (grid[rr]?.[c - 1] ?? "").trim().toUpperCase();
          if (p === "GK") gkMarkers++;
        }
      }
      if (gkMarkers >= 2) {
        sectionStarts.push(r);
      }
    }
  }

  const teams: SheetTeamSquad[] = [];
  const allPlayers: SheetSquadPlayer[] = [];

  for (let sIdx = 0; sIdx < sectionStarts.length; sIdx++) {
    const headerRow = sectionStarts[sIdx];
    const nextSectionRow =
      sIdx + 1 < sectionStarts.length ? sectionStarts[sIdx + 1] : grid.length;

    // Locate TOTAL SPENT and BALANCE rows inside this section
    let totalSpentRow = -1;
    let balanceRow = -1;
    for (let r = headerRow + 1; r < nextSectionRow; r++) {
      const rowJoined = (grid[r] ?? []).join(" ").toUpperCase();
      if (totalSpentRow === -1 && rowJoined.includes("TOTAL SPENT")) {
        totalSpentRow = r;
      } else if (balanceRow === -1 && rowJoined.includes("BALANCE")) {
        balanceRow = r;
      }
    }

    const playerEndRow =
      totalSpentRow !== -1 ? totalSpentRow : nextSectionRow;

    for (const nameCol of blockNameCols) {
      const rawTeamName = (grid[headerRow]?.[nameCol] ?? "").trim();
      if (!rawTeamName || isFormulaErrorOrNoise(rawTeamName)) continue;

      const posCol = nameCol - 1;
      const priceCol = nameCol + 1;
      const teamId = rawTeamName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");

      const players: SheetSquadPlayer[] = [];
      let lastPos: SheetPosition = "GK";

      for (let r = headerRow + 1; r < playerEndRow; r++) {
        const row = grid[r];
        if (!row) continue;

        const rawPos = (row[posCol] ?? "").trim().toUpperCase();
        if (VALID_POSITIONS.has(rawPos)) {
          lastPos = rawPos as SheetPosition;
        }

        const rawPlayerName = (row[nameCol] ?? "").trim();
        if (!rawPlayerName || isFormulaErrorOrNoise(rawPlayerName)) continue;
        if (/^\d+(\.\d+)?$/.test(rawPlayerName)) continue;

        const price = Math.max(0, parseNumericCell(row[priceCol]) ?? 0);
        const releaseClause = Math.round(price * 1.5);
        const selfReleaseRefund = price > 0 ? Math.min(price, 20) : 0;
        const selfReleaseLoss = Math.max(0, price - selfReleaseRefund);
        const isLoan = /\bloan\b/i.test(rawPlayerName);

        const player: SheetSquadPlayer = {
          id: `${teamId}-${r}-${rawPlayerName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
          name: rawPlayerName.replace(/\s+/g, " "),
          position: VALID_POSITIONS.has(rawPos)
            ? (rawPos as SheetPosition)
            : lastPos,
          price,
          releaseClause,
          selfReleaseRefund,
          selfReleaseLoss,
          team: rawTeamName,
          isLoan,
        };
        players.push(player);
        allPlayers.push(player);
      }

      if (players.length === 0) continue;

      const computedSpent = players.reduce((acc, p) => acc + p.price, 0);
      const sheetSpent =
        totalSpentRow !== -1
          ? parseNumericCell(grid[totalSpentRow]?.[priceCol])
          : null;
      const sheetBalance =
        balanceRow !== -1
          ? parseNumericCell(grid[balanceRow]?.[priceCol])
          : null;

      const countsByPosition: Record<SheetPosition, number> = {
        GK: 0,
        DEF: 0,
        MID: 0,
        FWD: 0,
      };
      for (const p of players) countsByPosition[p.position]++;

      teams.push({
        id: teamId,
        team: rawTeamName,
        players,
        totalSpent: sheetSpent !== null && sheetSpent > 0 ? sheetSpent : computedSpent,
        balance: sheetBalance !== null ? Math.max(0, sheetBalance) : 0,
        playerCount: players.length,
        countsByPosition,
      });
    }
  }

  return {
    sheetUrl: BLUNDERSLIGA_SHEET_VIEW_URL,
    fetchedAt: new Date().toISOString(),
    teams,
    allPlayers,
  };
}

let cachedSheet: { data: SheetSquadsPayload; expiresAt: number } | null = null;
const CACHE_TTL_MS = 45_000;

export async function fetchBlundersligaSheetSquads(
  forceRefresh = false
): Promise<SheetSquadsPayload> {
  if (!forceRefresh && cachedSheet && Date.now() < cachedSheet.expiresAt) {
    return cachedSheet.data;
  }

  const res = await fetch(BLUNDERSLIGA_SHEET_CSV_URL, {
    redirect: "follow",
    cache: "no-store",
    headers: {
      "User-Agent": "Blundersliga-Tracker/1.0",
    },
  });

  if (!res.ok) {
    throw new Error(`Failed to fetch Google Sheet CSV (HTTP ${res.status}).`);
  }

  const csvText = await res.text();
  const parsed = parseBlundersligaSheetCsv(csvText);

  cachedSheet = {
    data: parsed,
    expiresAt: Date.now() + CACHE_TTL_MS,
  };

  return parsed;
}
