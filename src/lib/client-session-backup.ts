import type {
  ExtractionResult,
  FixtureRecord,
  MatchRecord,
  TeamLogoMap,
  TeamStanding,
  TeamSquad,
} from "./types";

const LOCAL_STORAGE_TABLE_KEY = "blundersliga_table_state_permanent_v2";
const LOCAL_STORAGE_FIXTURES_KEY = "blundersliga_fixtures_permanent_v2";
const LOCAL_STORAGE_EXTRACTIONS_KEY = "blundersliga_pending_extractions_v2";
const LOCAL_STORAGE_SQUADS_KEY = "blundersliga_squads_permanent_v2";

export async function safeParseJson<T = Record<string, unknown>>(
  res: Response
): Promise<T> {
  const text = await res.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(
      `Server returned a non-JSON response (HTTP ${res.status}): ${text.slice(0, 140)}`
    );
  }
}

// ============================================================================
// 1. Pending Screenshot Extractions
// ============================================================================

export function savePendingExtractionsToSession(
  extractions: Array<ExtractionResult & { confirmed?: boolean }>
): void {
  if (typeof window === "undefined") return;
  try {
    const data = JSON.stringify(extractions);
    window.localStorage?.setItem(LOCAL_STORAGE_EXTRACTIONS_KEY, data);
    window.sessionStorage?.setItem(LOCAL_STORAGE_EXTRACTIONS_KEY, data);
  } catch {
    // Ignore storage quota errors
  }
}

export function loadPendingExtractionsFromSession(
  requestedIds?: string[]
): Array<ExtractionResult & { confirmed?: boolean }> {
  if (typeof window === "undefined") return [];
  try {
    const raw =
      window.localStorage?.getItem(LOCAL_STORAGE_EXTRACTIONS_KEY) ||
      window.sessionStorage?.getItem(LOCAL_STORAGE_EXTRACTIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Array<
      ExtractionResult & { confirmed?: boolean }
    >;
    if (!Array.isArray(parsed)) return [];
    if (requestedIds && requestedIds.length > 0) {
      const filtered = parsed.filter((item) =>
        requestedIds.includes(item.screenshotId)
      );
      if (filtered.length > 0) return filtered;
    }
    return parsed;
  } catch {
    return [];
  }
}

// ============================================================================
// 2. Points Table & Match Results (Permanent LocalStorage)
// ============================================================================

export function saveBackupTableStateToSession(state: {
  standings: TeamStanding[];
  recentMatches: MatchRecord[];
  teamLogos?: TeamLogoMap;
}): void {
  if (typeof window === "undefined") return;
  try {
    const existing = loadBackupTableStateFromSession();
    const payload = JSON.stringify({
      standings: state.standings,
      recentMatches: state.recentMatches,
      teamLogos: state.teamLogos ?? existing?.teamLogos ?? {},
      savedAt: new Date().toISOString(),
    });
    // Write to permanent localStorage (never expires after 1 hour)
    window.localStorage?.setItem(LOCAL_STORAGE_TABLE_KEY, payload);
    // Also write to sessionStorage
    window.sessionStorage?.setItem(LOCAL_STORAGE_TABLE_KEY, payload);
  } catch {
    // Ignore storage errors
  }
}

export function loadBackupTableStateFromSession(): {
  standings: TeamStanding[];
  recentMatches: MatchRecord[];
  teamLogos: TeamLogoMap;
  savedAt?: string;
} | null {
  if (typeof window === "undefined") return null;
  try {
    const raw =
      window.localStorage?.getItem(LOCAL_STORAGE_TABLE_KEY) ||
      window.sessionStorage?.getItem(LOCAL_STORAGE_TABLE_KEY) ||
      window.localStorage?.getItem("pitchtable_backup_state_v1") ||
      window.sessionStorage?.getItem("pitchtable_backup_state_v1");
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return {
      standings: Array.isArray(parsed?.standings) ? parsed.standings : [],
      recentMatches: Array.isArray(parsed?.recentMatches)
        ? parsed.recentMatches
        : [],
      teamLogos:
        parsed?.teamLogos && typeof parsed.teamLogos === "object"
          ? parsed.teamLogos
          : {},
      savedAt: parsed?.savedAt,
    };
  } catch {
    return null;
  }
}

// ============================================================================
// 3. Tournament Fixtures (Permanent LocalStorage)
// ============================================================================

export function saveFixturesBackupToStorage(fixtures: FixtureRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    const payload = JSON.stringify({
      fixtures,
      savedAt: new Date().toISOString(),
    });
    window.localStorage?.setItem(LOCAL_STORAGE_FIXTURES_KEY, payload);
    window.sessionStorage?.setItem(LOCAL_STORAGE_FIXTURES_KEY, payload);
  } catch {
    // Ignore
  }
}

export function loadFixturesBackupFromStorage(): FixtureRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw =
      window.localStorage?.getItem(LOCAL_STORAGE_FIXTURES_KEY) ||
      window.sessionStorage?.getItem(LOCAL_STORAGE_FIXTURES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed?.fixtures) ? parsed.fixtures : [];
  } catch {
    return [];
  }
}

// ============================================================================
// 4. Team Squads (Permanent LocalStorage)
// ============================================================================

export function saveSquadsBackupToStorage(squads: Record<string, TeamSquad>): void {
  if (typeof window === "undefined") return;
  try {
    const payload = JSON.stringify({
      squads,
      savedAt: new Date().toISOString(),
    });
    window.localStorage?.setItem(LOCAL_STORAGE_SQUADS_KEY, payload);
    window.sessionStorage?.setItem(LOCAL_STORAGE_SQUADS_KEY, payload);
  } catch {
    // Ignore
  }
}

export function loadSquadsBackupFromStorage(): Record<string, TeamSquad> {
  if (typeof window === "undefined") return {};
  try {
    const raw =
      window.localStorage?.getItem(LOCAL_STORAGE_SQUADS_KEY) ||
      window.sessionStorage?.getItem(LOCAL_STORAGE_SQUADS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed?.squads && typeof parsed.squads === "object" ? parsed.squads : {};
  } catch {
    return {};
  }
}

// ============================================================================
// 5. One-Click Backup Export & Import (JSON File)
// ============================================================================

export function exportTournamentBackupJson(): void {
  if (typeof window === "undefined") return;
  const tableData = loadBackupTableStateFromSession();
  const fixturesData = loadFixturesBackupFromStorage();
  const squadsData = loadSquadsBackupFromStorage();

  const fullBackup = {
    appName: "Blundersliga Tournament Tracker",
    exportedAt: new Date().toISOString(),
    version: "2.1",
    standings: tableData?.standings || [],
    recentMatches: tableData?.recentMatches || [],
    teamLogos: tableData?.teamLogos || {},
    fixtures: fixturesData || [],
    squads: squadsData || {},
  };

  const blob = new Blob([JSON.stringify(fullBackup, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `blundersliga-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
