import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { getPersistentStore, savePersistentStore } from "@/lib/persistent-store";
import {
  confirmMatchResultExtraction,
  confirmPointsTableExtraction,
  deleteMatchById,
  deleteTeamFromTable,
  getStandingsState,
  getTeamLogos,
  saveTeamLogos,
  resetAllTableData,
  syncLocalStoreFromBackup,
  updateMatchEntry,
  updateTeamStandingRow,
} from "@/lib/supabase-server";
import { validateMatchData, validateTableRows } from "@/lib/table-engine";
import {
  ExtractedMatchData,
  ExtractedTableRow,
  MatchRecord,
  ScreenshotType,
  TeamLogoMap,
  TeamStanding,
} from "@/lib/types";

/** Saves badge logos detected in a match screenshot (never deletes existing logos). */
async function saveMatchLogos(match: ExtractedMatchData) {
  const entries: Record<string, string> = {};
  if (typeof match.homeLogo === "string" && match.homeLogo) entries[match.homeTeam] = match.homeLogo;
  if (typeof match.awayLogo === "string" && match.awayLogo) entries[match.awayTeam] = match.awayLogo;
  if (Object.keys(entries).length > 0) await saveTeamLogos(entries);
}

export async function GET(request: NextRequest) {
  try {
    // On Vercel without Supabase: authenticated admin may pass cached backup via
    // ?backup=<base64-json> so a cold-start container can restore /tmp state
    // before returning data. Safe to ignore if Supabase is configured.
    const backupParam = request.nextUrl.searchParams.get("backup");
    if (backupParam && (await isAdminAuthenticated())) {
      try {
        const decoded = JSON.parse(
          Buffer.from(backupParam, "base64").toString("utf8")
        ) as {
          standings?: TeamStanding[];
          recentMatches?: MatchRecord[];
          teamLogos?: TeamLogoMap;
        };
        await syncLocalStoreFromBackup(decoded);
      } catch {
        // Ignore malformed backup param — not critical
      }
    }

    const state = await getStandingsState();
    return NextResponse.json(state);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load points table.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      action?: string;
      screenshotId?: string;
      screenshotType?: ScreenshotType;
      matchData?: ExtractedMatchData;
      tableRows?: ExtractedTableRow[];
      backupState?: {
        standings?: TeamStanding[];
        recentMatches?: MatchRecord[];
        teamLogos?: TeamLogoMap;
      };
    };

    const isAdmin = await isAdminAuthenticated();
    if (!isAdmin) {
      return NextResponse.json(
        { error: "শুধুমাত্র অ্যাডমিন ফলাফল বা টেবিল যুক্ত করতে পারবেন।" },
        { status: 403 }
      );
    }

    // Auto-hydration: if authenticated admin provides persistent backupState and server table is empty,
    // re-hydrate the server cache so all users immediately get the data
    if (body.action === "sync_backup" && body.backupState) {
      await syncLocalStoreFromBackup(body.backupState);
      const state = await getStandingsState();
      return NextResponse.json(state);
    }

    if (body.backupState) {
      await syncLocalStoreFromBackup(body.backupState);
    }

    if (body.screenshotType === "match_result") {
      const validationErrors = validateMatchData(body.matchData);
      if (validationErrors.length > 0) {
        return NextResponse.json(
          { error: validationErrors.join(" ") },
          { status: 400 }
        );
      }

      const match = body.matchData!;
      const result = await confirmMatchResultExtraction({
        screenshotId: body.screenshotId,
        homeTeam: match.homeTeam.trim(),
        awayTeam: match.awayTeam.trim(),
        homeScore: Math.trunc(Number(match.homeScore)),
        awayScore: Math.trunc(Number(match.awayScore)),
      });

      await saveMatchLogos(match);
      const updatedState = await getStandingsState();

      return NextResponse.json({
        teamLogos: updatedState.teamLogos,
        message: `Match result (${match.homeTeam.trim()} ${match.homeScore} - ${match.awayScore} ${match.awayTeam.trim()}) confirmed and points table updated.`,
        standings: result.standings,
        recentMatches: updatedState.recentMatches,
        match: result.match,
      });
    }

    if (body.screenshotType === "points_table") {
      const validationErrors = validateTableRows(body.tableRows);
      if (validationErrors.length > 0) {
        return NextResponse.json(
          { error: validationErrors.join(" ") },
          { status: 400 }
        );
      }

      const standings = await confirmPointsTableExtraction({
        screenshotId: body.screenshotId,
        rows: body.tableRows!,
      });

      const updatedState = await getStandingsState();

      return NextResponse.json({
        message: `Points table with ${standings.length} teams confirmed and saved.`,
        standings,
        recentMatches: updatedState.recentMatches,
        teamLogos: updatedState.teamLogos,
      });
    }

    return NextResponse.json(
      {
        error:
          "Please select whether the screenshot is a Match Result or a Points Table before confirming.",
      },
      { status: 400 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update points table.";
    const status =
      message.toLowerCase().includes("duplicate") ||
      message.toLowerCase().includes("already been")
        ? 409
        : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const isAdmin = await isAdminAuthenticated();
    if (!isAdmin) {
      return NextResponse.json(
        { error: "শুধুমাত্র অ্যাডমিন এন্ট্রি এডিট করতে পারবেন।" },
        { status: 403 }
      );
    }
    const body = (await request.json()) as {
      action: "edit_match" | "edit_team" | "set_logo";
      team?: string;
      logoUrl?: string | null;
      matchId?: string;
      screenshotId?: string;
      matchData?: ExtractedMatchData;
      originalTeamNormalized?: string;
      teamRow?: {
        team: string;
        W: number;
        D: number;
        L: number;
        GF: number;
        GA: number;
      };
      backupState?: {
        standings?: TeamStanding[];
        recentMatches?: MatchRecord[];
        teamLogos?: TeamLogoMap;
      };
    };

    if (body.backupState) {
      await syncLocalStoreFromBackup(body.backupState);
    }

    if (body.action === "edit_match") {
      const validationErrors = validateMatchData(body.matchData);
      if (validationErrors.length > 0) {
        return NextResponse.json(
          { error: validationErrors.join(" ") },
          { status: 400 }
        );
      }

      const match = body.matchData!;
      const result = await updateMatchEntry({
        matchId: body.matchId,
        screenshotId: body.screenshotId,
        homeTeam: match.homeTeam.trim(),
        awayTeam: match.awayTeam.trim(),
        homeScore: Math.trunc(Number(match.homeScore)),
        awayScore: Math.trunc(Number(match.awayScore)),
      });

      await saveMatchLogos(match);

      return NextResponse.json({
        message: `Updated match result to ${match.homeTeam.trim()} ${match.homeScore} - ${match.awayScore} ${match.awayTeam.trim()} and recalculated Points Table.`,
        standings: result.standings,
        recentMatches: result.recentMatches,
        match: result.match,
        teamLogos: await getTeamLogos(),
      });
    }

    if (body.action === "set_logo") {
      const team = body.team?.trim();
      if (!team) {
        return NextResponse.json(
          { error: "Team name is required to set a logo." },
          { status: 400 }
        );
      }
      if (body.logoUrl !== null && typeof body.logoUrl !== "string") {
        return NextResponse.json(
          { error: "Invalid logo image." },
          { status: 400 }
        );
      }
      const teamLogos = await saveTeamLogos({ [team]: body.logoUrl ?? null });
      return NextResponse.json({
        message: body.logoUrl
          ? `Logo updated for "${team}".`
          : `Logo removed for "${team}".`,
        teamLogos,
      });
    }

    if (body.action === "edit_team" && body.teamRow && body.originalTeamNormalized) {
      if (!body.teamRow.team.trim()) {
        return NextResponse.json(
          { error: "Team name cannot be empty." },
          { status: 400 }
        );
      }
      const result = await updateTeamStandingRow({
        originalTeamNormalized: body.originalTeamNormalized,
        team: body.teamRow.team.trim(),
        W: Math.max(0, Math.trunc(Number(body.teamRow.W) || 0)),
        D: Math.max(0, Math.trunc(Number(body.teamRow.D) || 0)),
        L: Math.max(0, Math.trunc(Number(body.teamRow.L) || 0)),
        GF: Math.max(0, Math.trunc(Number(body.teamRow.GF) || 0)),
        GA: Math.max(0, Math.trunc(Number(body.teamRow.GA) || 0)),
      });

      return NextResponse.json({
        message: `Updated standings row for "${body.teamRow.team.trim()}".`,
        standings: result.standings,
        recentMatches: result.recentMatches,
        teamLogos: await getTeamLogos(),
      });
    }

    return NextResponse.json(
      { error: "Invalid edit action payload." },
      { status: 400 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to edit entry.";
    const status =
      message.toLowerCase().includes("duplicate") ||
      message.toLowerCase().includes("already been") ||
      message.toLowerCase().includes("maximum 2")
        ? 409
        : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const isAdmin = await isAdminAuthenticated();
    if (!isAdmin) {
      return NextResponse.json(
        { error: "শুধুমাত্র অ্যাডমিন এন্ট্রি ডিলিট করতে পারবেন।" },
        { status: 403 }
      );
    }
    const matchId = request.nextUrl.searchParams.get("matchId");
    const team = request.nextUrl.searchParams.get("team");

    try {
      const body = await request.json();
      if (body?.backupState) {
        await syncLocalStoreFromBackup(body.backupState);
      }
    } catch {
      // Optional JSON body on DELETE
    }

    if (matchId) {
      const result = await deleteMatchById(matchId);
      return NextResponse.json({
        message:
          "Match entry deleted and its points/goals have been subtracted from the Points Table.",
        standings: result.standings,
        recentMatches: result.recentMatches,
      });
    }

    if (team) {
      const result = await deleteTeamFromTable(team);
      return NextResponse.json({
        message: `Team "${team}" has been removed from the Points Table.`,
        standings: result.standings,
        recentMatches: result.recentMatches,
      });
    }

    await resetAllTableData();
    return NextResponse.json({
      message: "Points table and recorded matches have been reset.",
      standings: [],
      recentMatches: [],
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to delete entry.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
