"use client";

import { Suspense, useEffect, useState, useCallback, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeftRight,
  Check,
  CheckCircle2,
  Loader2,
  Pencil,
  RefreshCw,
  Calendar,
  Trash2,
  Upload,
  Download,
  AlertCircle,
  History,
  Info,
  X,
  Users,
  TrendingUp,
} from "lucide-react";
import { EditTeamPayload, StandingsTable } from "@/components/StandingsTable";
import {
  exportTournamentBackupJson,
  loadBackupTableStateFromSession,
  loadFixturesBackupFromStorage,
  safeParseJson,
  saveBackupTableStateToSession,
} from "@/lib/client-session-backup";
import { normalizeTeamName } from "@/lib/table-engine";
import { FixtureRecord, MatchRecord, TeamLogoMap, TeamStanding } from "@/lib/types";
import { TeamLogo, getTeamLogoUrl } from "@/components/TeamLogo";
import { TeamPerformanceGraph } from "@/components/TeamPerformanceGraph";

function PointsTableContent() {
  const searchParams = useSearchParams();
  const justUpdated = searchParams.get("updated") === "1";

  const [standings, setStandings] = useState<TeamStanding[]>([]);
  const [recentMatches, setRecentMatches] = useState<MatchRecord[]>([]);
  const [fixtures, setFixtures] = useState<FixtureRecord[]>([]);
  const [showQualification, setShowQualification] = useState(false);
  const [teamLogos, setTeamLogos] = useState<TeamLogoMap>({});
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isResetting, setIsResetting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingMatchId, setEditingMatchId] = useState<string | null>(null);
  const [savingMatchEdit, setSavingMatchEdit] = useState(false);
  const [matchEditForm, setMatchEditForm] = useState<{
    homeTeam: string;
    awayTeam: string;
    homeScore: number;
    awayScore: number;
  }>({
    homeTeam: "",
    awayTeam: "",
    homeScore: 0,
    awayScore: 0,
  });

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(
    justUpdated
      ? "Points table successfully updated and saved to the database!"
      : null
  );

  const fetchTableData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      // Pass session backup as a URL param so a cold-start Vercel container
      // can restore its /tmp store before reading — zero cost when Supabase is set.
      let url = "/api/table";
      const sessionBackup = loadBackupTableStateFromSession();
      if (sessionBackup && sessionBackup.standings.length > 0) {
        try {
          const json = JSON.stringify({
            standings: sessionBackup.standings,
            recentMatches: sessionBackup.recentMatches,
            teamLogos: sessionBackup.teamLogos ?? {},
          });
          const encoded = btoa(unescape(encodeURIComponent(json)));
          // Keep URL length reasonable — skip if too large
          if (encoded.length < 8000) {
            url = `/api/table?backup=${encodeURIComponent(encoded)}`;
          }
        } catch {
          // Ignore encode errors
        }
      }

      const res = await fetch(url, { cache: "no-store" });
      const data = await safeParseJson<{
        error?: string;
        standings?: TeamStanding[];
        recentMatches?: MatchRecord[];
        teamLogos?: TeamLogoMap;
        storageMode?: "supabase" | "local-server";
      }>(res);
      if (!res.ok) {
        throw new Error(data.error || "Failed to fetch points table.");
      }
      const srvStandings = data.standings ?? [];
      const srvMatches = data.recentMatches ?? [];
      const srvLogos = data.teamLogos ?? {};

      if (srvStandings.length > 0 || data.storageMode === "supabase") {
        setStandings(srvStandings);
        setRecentMatches(srvMatches);
        setTeamLogos(srvLogos);
        saveBackupTableStateToSession({
          standings: srvStandings,
          recentMatches: srvMatches,
          teamLogos: srvLogos,
        });
      } else {
        const backup = loadBackupTableStateFromSession();
        if (backup && backup.standings.length > 0) {
          setStandings(backup.standings);
          setRecentMatches(backup.recentMatches);
          setTeamLogos(backup.teamLogos ?? {});

          // Auto-sync back to server only when authenticated as admin
          if (isAdmin) {
            fetch("/api/table", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                action: "sync_backup",
                backupState: {
                  standings: backup.standings,
                  recentMatches: backup.recentMatches,
                  teamLogos: backup.teamLogos,
                },
              }),
            }).catch(() => {});
          }
        } else {
          setStandings([]);
          setRecentMatches([]);
          setTeamLogos({});
        }
      }

      // Also fetch fixtures to determine if all matches are finished
      try {
        const fixRes = await fetch("/api/fixtures", { cache: "no-store" });
        if (fixRes.ok) {
          const fixData = await fixRes.json();
          if (Array.isArray(fixData.fixtures)) {
            setFixtures(fixData.fixtures);
          } else {
            setFixtures(loadFixturesBackupFromStorage());
          }
        } else {
          setFixtures(loadFixturesBackupFromStorage());
        }
      } catch {
        setFixtures(loadFixturesBackupFromStorage());
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not load points table."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTableData();
    checkAdmin();
  }, [fetchTableData]);

  async function checkAdmin() {
    try {
      const res = await fetch("/api/auth");
      const data = await res.json();
      setIsAdmin(Boolean(data.isAdmin));
    } catch {
      setIsAdmin(false);
    }
  }

  // Determine 1st Leg vs 2nd Leg label for each match based on chronological order
  const legByMatchId = useMemo(() => {
    const map = new Map<string, 1 | 2>();
    const chronological = [...recentMatches].sort((a, b) =>
      a.createdAt.localeCompare(b.createdAt)
    );
    const pairCount = new Map<string, number>();

    for (const m of chronological) {
      const pairKey = [
        normalizeTeamName(m.homeTeam),
        normalizeTeamName(m.awayTeam),
      ]
        .sort()
        .join("::");
      const count = (pairCount.get(pairKey) ?? 0) + 1;
      pairCount.set(pairKey, count);
      map.set(m.id, count >= 2 ? 2 : 1);
    }
    return map;
  }, [recentMatches]);

  function startEditMatch(m: MatchRecord) {
    setErrorMsg(null);
    setEditingMatchId(m.id);
    setMatchEditForm({
      homeTeam: m.homeTeam,
      awayTeam: m.awayTeam,
      homeScore: m.homeScore,
      awayScore: m.awayScore,
    });
  }

  function handleSwapEditHomeAway() {
    setMatchEditForm((prev) => ({
      homeTeam: prev.awayTeam,
      awayTeam: prev.homeTeam,
      homeScore: prev.awayScore,
      awayScore: prev.homeScore,
    }));
  }

  async function handleSaveMatchEdit(matchId: string) {
    setSavingMatchEdit(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/table", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "edit_match",
          matchId,
          matchData: matchEditForm,
          backupState: { standings, recentMatches, teamLogos },
        }),
      });
      const data = await safeParseJson<{
        error?: string;
        message?: string;
        standings?: TeamStanding[];
        recentMatches?: MatchRecord[];
        teamLogos?: TeamLogoMap;
      }>(res);
      if (!res.ok) {
        throw new Error(data.error || "Failed to update match entry.");
      }

      const nextStandings = data.standings ?? standings;
      const nextMatches = data.recentMatches ?? recentMatches;
      const nextLogos = data.teamLogos ?? teamLogos;
      setStandings(nextStandings);
      setRecentMatches(nextMatches);
      setTeamLogos(nextLogos);
      saveBackupTableStateToSession({
        standings: nextStandings,
        recentMatches: nextMatches,
        teamLogos: nextLogos,
      });
      setEditingMatchId(null);
      setBannerMsg(
        data.message || "Match entry updated and Points Table recalculated."
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not update match entry."
      );
    } finally {
      setSavingMatchEdit(false);
    }
  }

  async function handleEditTeam(payload: EditTeamPayload) {
    setErrorMsg(null);
    try {
      const res = await fetch("/api/table", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "edit_team",
          originalTeamNormalized: payload.originalTeamNormalized,
          teamRow: {
            team: payload.team,
            W: payload.W,
            D: payload.D,
            L: payload.L,
            GF: payload.GF,
            GA: payload.GA,
          },
          backupState: { standings, recentMatches, teamLogos },
        }),
      });
      const data = await safeParseJson<{
        error?: string;
        message?: string;
        standings?: TeamStanding[];
        recentMatches?: MatchRecord[];
        teamLogos?: TeamLogoMap;
      }>(res);
      if (!res.ok) {
        throw new Error(data.error || "Failed to update team row.");
      }

      const nextStandings = data.standings ?? standings;
      const nextMatches = data.recentMatches ?? recentMatches;
      const nextLogos = data.teamLogos ?? teamLogos;
      setStandings(nextStandings);
      setRecentMatches(nextMatches);
      setTeamLogos(nextLogos);
      saveBackupTableStateToSession({
        standings: nextStandings,
        recentMatches: nextMatches,
        teamLogos: nextLogos,
      });
      setBannerMsg(data.message || `Updated "${payload.team}" in Points Table.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not update team entry."
      );
      throw err;
    }
  }

  async function handleUploadLogo(team: string, dataUrl: string) {
    setErrorMsg(null);
    try {
      const res = await fetch("/api/table", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set_logo",
          team,
          logoUrl: dataUrl,
          backupState: { standings, recentMatches, teamLogos },
        }),
      });
      const data = await safeParseJson<{
        error?: string;
        message?: string;
        teamLogos?: TeamLogoMap;
      }>(res);
      if (!res.ok) {
        throw new Error(data.error || "Failed to upload logo.");
      }
      const nextLogos = data.teamLogos ?? { ...teamLogos, [normalizeTeamName(team)]: dataUrl };
      setTeamLogos(nextLogos);
      saveBackupTableStateToSession({
        standings,
        recentMatches,
        teamLogos: nextLogos,
      });
      setBannerMsg(data.message || `Logo updated for "${team}".`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not upload logo."
      );
    }
  }

  async function handleDeleteMatch(matchId: string, label: string) {
    if (
      !window.confirm(
        `Delete match "${label}" and subtract its points/goals from the Points Table?`
      )
    ) {
      return;
    }

    setDeletingId(matchId);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/table?matchId=${encodeURIComponent(matchId)}`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            backupState: { standings, recentMatches, teamLogos },
          }),
        }
      );
      const data = await safeParseJson<{
        error?: string;
        message?: string;
        standings?: TeamStanding[];
        recentMatches?: MatchRecord[];
      }>(res);
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete match entry.");
      }

      const nextStandings = data.standings ?? [];
      const nextMatches = data.recentMatches ?? [];
      setStandings(nextStandings);
      setRecentMatches(nextMatches);
      saveBackupTableStateToSession({
        standings: nextStandings,
        recentMatches: nextMatches,
        teamLogos,
      });
      setBannerMsg(
        data.message || `Deleted match "${label}" and updated Points Table.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not delete match entry."
      );
    } finally {
      setDeletingId(null);
    }
  }

  async function handleDeleteTeam(teamName: string) {
    if (
      !window.confirm(
        `Delete team "${teamName}" from the Points Table?`
      )
    ) {
      return;
    }

    setDeletingId(teamName);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/table?team=${encodeURIComponent(teamName)}`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            backupState: { standings, recentMatches, teamLogos },
          }),
        }
      );
      const data = await safeParseJson<{
        error?: string;
        message?: string;
        standings?: TeamStanding[];
        recentMatches?: MatchRecord[];
      }>(res);
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete team entry.");
      }

      const nextStandings = data.standings ?? [];
      const nextMatches = data.recentMatches ?? [];
      setStandings(nextStandings);
      setRecentMatches(nextMatches);
      saveBackupTableStateToSession({
        standings: nextStandings,
        recentMatches: nextMatches,
        teamLogos,
      });
      setBannerMsg(
        data.message || `Removed "${teamName}" from the Points Table.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not delete team entry."
      );
    } finally {
      setDeletingId(null);
    }
  }

  async function handleResetTable() {
    if (
      !window.confirm(
        "Are you sure you want to clear the entire points table and all recorded matches?"
      )
    ) {
      return;
    }

    setIsResetting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/table", { method: "DELETE" });
      const data = await safeParseJson<{ error?: string }>(res);
      if (!res.ok) {
        throw new Error(data.error || "Failed to reset table.");
      }
      setStandings([]);
      setRecentMatches([]);
      setTeamLogos({});
      saveBackupTableStateToSession({ standings: [], recentMatches: [], teamLogos: {} });
      setBannerMsg("Points table has been reset.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not reset points table."
      );
    } finally {
      setIsResetting(false);
    }
  }

  const allMatchesFinished = fixtures.length > 0 && fixtures.every((f) => f.status === "finished");

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-emerald-900/60 pb-5">
        <div>
          <h1 className="text-2xl font-extrabold text-white sm:text-3xl">
            Football Points Table
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-emerald-100/70">
            Official standings sorted by{" "}
            <strong className="text-white">Points</strong>, then{" "}
            <strong className="text-white">Goal Difference (GD)</strong>, then{" "}
            <strong className="text-white">Goals Scored (GF)</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={fetchTableData}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-800/70 bg-emerald-950/60 px-3.5 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-900/70 transition cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </button>

          <Link
            href="/fixtures"
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/50 bg-amber-500/15 hover:bg-amber-500/25 px-3.5 py-2 text-xs font-bold text-amber-300 transition cursor-pointer"
          >
            <Calendar className="h-3.5 w-3.5" />
            <span>ফিক্সচার শিডিউল</span>
          </Link>

          <Link
            href="/roadmap"
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/50 bg-gradient-to-r from-amber-500/20 to-yellow-500/20 hover:from-amber-500/30 hover:to-yellow-500/30 px-3.5 py-2 text-xs font-bold text-amber-300 transition cursor-pointer shadow-sm"
          >
            <TrendingUp className="h-3.5 w-3.5 text-amber-400" />
            <span>ফিফা রোডম্যাপ</span>
          </Link>

          <Link
            href="/squads"
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/50 bg-emerald-500/15 hover:bg-emerald-500/25 px-3.5 py-2 text-xs font-bold text-emerald-300 transition cursor-pointer"
          >
            <Users className="h-3.5 w-3.5" />
            <span>স্কোয়াড প্রিভিউ</span>
          </Link>

          {standings.length > 0 && (
            <button
              type="button"
              onClick={() => setShowQualification((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                showQualification || allMatchesFinished
                  ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                  : "border-emerald-800/60 bg-emerald-950/60 text-emerald-200/80 hover:bg-emerald-900/60 hover:text-white"
              }`}
              title="টপ ৪ কোয়ালিফিকেশন (Q) এবং এলিমিনেশন (E) স্ট্যাটাস প্রদর্শন"
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              <span>{showQualification || allMatchesFinished ? "(Q) / (E) স্ট্যাটাস: অন" : "(Q) / (E) প্রিভিউ"}</span>
            </button>
          )}

          {standings.length > 0 && (
            <button
              type="button"
              onClick={exportTournamentBackupJson}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-700/60 bg-emerald-950/60 hover:bg-emerald-900/70 px-3 py-2 text-xs font-semibold text-emerald-300 transition cursor-pointer"
              title="পুরো টুর্নামেন্ট ডাটা ব্যাকআপ ফাইল হিসেবে ডাউনলোড করুন"
            >
              <Download className="h-3.5 w-3.5" />
              <span>ব্যাকআপ</span>
            </button>
          )}

          {isAdmin && standings.length > 0 && (
            <button
              type="button"
              disabled={isResetting}
              onClick={handleResetTable}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-800/60 bg-rose-950/40 px-3.5 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-900/50 transition cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{isResetting ? "Resetting..." : "Reset All"}</span>
            </button>
          )}

          {isAdmin && (
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs sm:text-sm font-bold text-slate-950 shadow-md shadow-emerald-500/20 hover:bg-emerald-400 transition"
            >
              <Upload className="h-4 w-4" />
              <span>Upload Screenshot</span>
            </Link>
          )}
        </div>
      </div>

      {/* Success Banner */}
      {bannerMsg && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-950/50 p-4 text-sm text-emerald-200">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
            <span>{bannerMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setBannerMsg(null)}
            className="text-xs text-emerald-300/70 hover:text-white cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Error Banner */}
      {errorMsg && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-rose-500/40 bg-rose-950/40 p-4 text-sm text-rose-200">
          <AlertCircle className="h-5 w-5 shrink-0 text-rose-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Main Points Table (with per-row Edit & Delete buttons) */}
      {loading ? (
        <div className="flex items-center justify-center rounded-3xl border border-emerald-900/60 bg-[#0b1b14]/80 p-16 text-emerald-200">
          <Loader2 className="mr-2.5 h-6 w-6 animate-spin text-emerald-400" />
          <span>Loading standings...</span>
        </div>
      ) : (
        <StandingsTable
          standings={standings}
          teamLogos={teamLogos}
          allMatchesFinished={allMatchesFinished}
          showQualificationStatus={showQualification || allMatchesFinished}
          onEditTeam={isAdmin ? handleEditTeam : undefined}
          onDeleteTeam={isAdmin ? handleDeleteTeam : undefined}
          onUploadLogo={isAdmin ? handleUploadLogo : undefined}
        />
      )}

      {/* Lucrative Performance & Win Percentage Graph */}
      {standings.length > 0 && (
        <TeamPerformanceGraph
          standings={standings}
          teamLogos={teamLogos}
        />
      )}

      {/* Legend & Rules Card + Recent Confirmed Matches */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 rounded-2xl border border-emerald-900/60 bg-[#0b1b14]/80 p-5 space-y-3">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Info className="h-4 w-4 text-emerald-400" />
            <span>Home &amp; Away (1st / 2nd Leg) &amp; Table Rules</span>
          </h2>
          <div className="grid grid-cols-2 gap-2 text-xs text-emerald-100/75">
            <div>
              <strong className="text-white">P</strong>: Played (W + D + L)
            </div>
            <div>
              <strong className="text-white">W</strong>: Won (3 points)
            </div>
            <div>
              <strong className="text-white">D</strong>: Drawn (1 point)
            </div>
            <div>
              <strong className="text-white">L</strong>: Lost (0 points)
            </div>
            <div>
              <strong className="text-white">GF</strong>: Goals For
            </div>
            <div>
              <strong className="text-white">GA</strong>: Goals Against
            </div>
            <div>
              <strong className="text-white">GD</strong>: Goal Difference (GF &minus; GA)
            </div>
            <div>
              <strong className="text-white">Pts</strong>: Total Points
            </div>
          </div>
          <div className="pt-2 text-[11px] text-emerald-200/70 border-t border-emerald-900/40 space-y-1">
            <p>
              &bull; <strong className="text-emerald-300">1st Leg &amp; 2nd Leg Rule</strong>: Each pair of teams can play twice &mdash; once as <strong className="text-white">Team A (Home) vs Team B (Away)</strong> and once as <strong className="text-white">Team B (Home) vs Team A (Away)</strong>. Duplicate same-direction legs are automatically blocked.
            </p>
            <p>
              &bull; <strong className="text-emerald-300">Edit or Undo</strong>: Click the <strong className="text-white">Edit (Pencil)</strong> or <strong className="text-white">Delete (Trash)</strong> button on any team row or confirmed match to fix a wrong screenshot entry.
            </p>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-2xl border border-emerald-900/60 bg-[#0b1b14]/80 p-5 space-y-3">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <History className="h-4 w-4 text-emerald-400" />
            <span>
              Confirmed Match Results (1st &amp; 2nd Leg &bull; Edit or Delete)
            </span>
          </h2>
          {recentMatches.length === 0 ? (
            <p className="text-xs text-emerald-200/55">
              No individual match score screenshots have been applied yet. When you confirm a match score screenshot, it is recorded here so you can edit or delete it anytime.
            </p>
          ) : (
            <ul className="divide-y divide-emerald-900/40 text-xs">
              {recentMatches.map((m) => {
                const label = `${m.homeTeam} ${m.homeScore} - ${m.awayScore} ${m.awayTeam}`;
                const legNum = legByMatchId.get(m.id) ?? 1;
                const isEditing = editingMatchId === m.id;
                const homeLogoUrl = getTeamLogoUrl(teamLogos, m.homeTeam);
                const awayLogoUrl = getTeamLogoUrl(teamLogos, m.awayTeam);

                if (isEditing) {
                  return (
                    <li
                      key={m.id}
                      className="py-3 px-2.5 my-1 rounded-xl border border-emerald-600/50 bg-[#07140e] space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                          Editing Match Result (Points Table Recalculates Automatically)
                        </span>
                        <button
                          type="button"
                          onClick={handleSwapEditHomeAway}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500 hover:text-slate-950 transition cursor-pointer"
                          title="Swap Home and Away teams & scores (2nd Leg)"
                        >
                          <ArrowLeftRight className="h-3 w-3" />
                          <span>Swap Home &#8644; Away</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-11 gap-2 items-center">
                        <div className="sm:col-span-4">
                          <label className="block text-[10px] text-emerald-300/80 mb-0.5">
                            Home Team
                          </label>
                          <input
                            type="text"
                            value={matchEditForm.homeTeam}
                            onChange={(e) =>
                              setMatchEditForm((prev) => ({
                                ...prev,
                                homeTeam: e.target.value,
                              }))
                            }
                            className="w-full rounded-lg border border-emerald-700 bg-[#0b1b14] px-2.5 py-1.5 text-xs font-semibold text-white outline-none"
                          />
                        </div>

                        <div className="sm:col-span-1">
                          <label className="block text-[10px] text-center text-emerald-300/80 mb-0.5">
                            Home
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={matchEditForm.homeScore}
                            onChange={(e) =>
                              setMatchEditForm((prev) => ({
                                ...prev,
                                homeScore: Math.max(
                                  0,
                                  parseInt(e.target.value || "0", 10) || 0
                                ),
                              }))
                            }
                            className="w-full rounded-lg border border-emerald-700 bg-[#0b1b14] px-1.5 py-1.5 text-center text-xs font-bold text-white outline-none"
                          />
                        </div>

                        <div className="hidden sm:flex sm:col-span-1 items-center justify-center pt-3 font-bold text-emerald-400">
                          VS
                        </div>

                        <div className="sm:col-span-1">
                          <label className="block text-[10px] text-center text-emerald-300/80 mb-0.5">
                            Away
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={matchEditForm.awayScore}
                            onChange={(e) =>
                              setMatchEditForm((prev) => ({
                                ...prev,
                                awayScore: Math.max(
                                  0,
                                  parseInt(e.target.value || "0", 10) || 0
                                ),
                              }))
                            }
                            className="w-full rounded-lg border border-emerald-700 bg-[#0b1b14] px-1.5 py-1.5 text-center text-xs font-bold text-white outline-none"
                          />
                        </div>

                        <div className="sm:col-span-4">
                          <label className="block text-[10px] text-emerald-300/80 mb-0.5">
                            Away Team
                          </label>
                          <input
                            type="text"
                            value={matchEditForm.awayTeam}
                            onChange={(e) =>
                              setMatchEditForm((prev) => ({
                                ...prev,
                                awayTeam: e.target.value,
                              }))
                            }
                            className="w-full rounded-lg border border-emerald-700 bg-[#0b1b14] px-2.5 py-1.5 text-xs font-semibold text-white outline-none"
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          disabled={savingMatchEdit}
                          onClick={() => setEditingMatchId(null)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1 text-[11px] font-semibold text-slate-300 hover:bg-slate-700 transition cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                          <span>Cancel</span>
                        </button>
                        <button
                          type="button"
                          disabled={savingMatchEdit}
                          onClick={() => handleSaveMatchEdit(m.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1 text-[11px] font-bold text-slate-950 hover:bg-emerald-400 transition cursor-pointer disabled:opacity-50"
                        >
                          <Check className="h-3 w-3" />
                          <span>
                            {savingMatchEdit ? "Saving..." : "Save Match Edit"}
                          </span>
                        </button>
                      </div>
                    </li>
                  );
                }

                return (
                  <li
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                          legNum === 2
                            ? "bg-sky-500/20 border border-sky-400/40 text-sky-300"
                            : "bg-emerald-500/15 border border-emerald-500/30 text-emerald-300"
                        }`}
                      >
                        {legNum === 2 ? "2nd Leg" : "1st Leg"}
                      </span>

                      <span className="flex items-center gap-1.5 font-semibold text-white">
                        <TeamLogo team={m.homeTeam} logoUrl={homeLogoUrl} size={24} />
                        {m.homeTeam}{" "}
                        <span className="text-[10px] font-normal text-emerald-300/70">
                          (H)
                        </span>{" "}
                        <span className="mx-1.5 rounded bg-emerald-500/20 px-2 py-0.5 text-emerald-300 font-bold">
                          {m.homeScore} - {m.awayScore}
                        </span>{" "}
                        {m.awayTeam}{" "}
                        <span className="text-[10px] font-normal text-emerald-300/70">
                          (A)
                        </span>
                        <TeamLogo team={m.awayTeam} logoUrl={awayLogoUrl} size={24} />
                      </span>
                    </div>

                    {isAdmin && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => startEditMatch(m)}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-700/60 bg-emerald-950/50 px-2 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500 hover:text-slate-950 transition cursor-pointer"
                          title={`Edit match "${label}"`}
                        >
                          <Pencil className="h-3 w-3" />
                          <span>Edit</span>
                        </button>

                        <button
                          type="button"
                          disabled={deletingId === m.id}
                          onClick={() => handleDeleteMatch(m.id, label)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-800/50 bg-rose-950/40 px-2 py-1 text-[11px] font-semibold text-rose-300 hover:bg-rose-600 hover:text-white transition cursor-pointer disabled:opacity-50"
                          title={`Delete match "${label}" and subtract points`}
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Delete</span>
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

export default function PointsTablePage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center p-16 text-emerald-300">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" />
          <span>Loading points table...</span>
        </div>
      }
    >
      <PointsTableContent />
    </Suspense>
  );
}
