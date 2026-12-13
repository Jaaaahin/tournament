"use client";

import { useEffect, useState, useMemo, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  Trophy,
  Calendar,
  Shield,
  TrendingUp,
  Target,
  Swords,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Users,
  Clock,
  Sparkles,
  ArrowRight,
  Flame,
  ChevronRight,
  Download,
  Info,
} from "lucide-react";
import { TeamLogo, getTeamLogoUrl } from "@/components/TeamLogo";
import { TeamPerformanceGraph } from "@/components/TeamPerformanceGraph";
import {
  exportTournamentBackupJson,
  loadBackupTableStateFromSession,
  loadFixturesBackupFromStorage,
  saveBackupTableStateToSession,
  saveFixturesBackupToStorage,
} from "@/lib/client-session-backup";
import { FixtureRecord, TeamLogoMap, TeamStanding } from "@/lib/types";

export default function RoadmapPageWrapper() {
  return (
    <Suspense fallback={<div className="p-12 text-center text-amber-200">রোডম্যাপ লোড হচ্ছে...</div>}>
      <RoadmapPage />
    </Suspense>
  );
}

function RoadmapPage() {
  const searchParams = useSearchParams();
  const urlTeam = searchParams.get("team");

  const [standings, setStandings] = useState<TeamStanding[]>([]);
  const [fixtures, setFixtures] = useState<FixtureRecord[]>([]);
  const [teamLogos, setTeamLogos] = useState<TeamLogoMap>({});
  const [selectedTeam, setSelectedTeam] = useState<string>("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    try {
      // 1. Load Standings & Table
      const tableRes = await fetch("/api/table", { cache: "no-store" });
      const tableData = await tableRes.json();
      const srvStandings: TeamStanding[] = tableData.standings || [];
      const srvLogos: TeamLogoMap = tableData.teamLogos || {};

      // 2. Load Fixtures
      const fixRes = await fetch("/api/fixtures", { cache: "no-store" });
      const fixData = await fixRes.json();
      const srvFixtures: FixtureRecord[] = fixData.fixtures || [];

      if (srvStandings.length > 0) {
        setStandings(srvStandings);
        saveBackupTableStateToSession({
          standings: srvStandings,
          recentMatches: tableData.recentMatches || [],
          teamLogos: srvLogos,
        });
      } else {
        const localTable = loadBackupTableStateFromSession();
        if (localTable && localTable.standings.length > 0) {
          setStandings(localTable.standings);
        }
      }

      if (srvFixtures.length > 0) {
        setFixtures(srvFixtures);
        saveFixturesBackupToStorage(srvFixtures);
      } else {
        const localFix = loadFixturesBackupFromStorage();
        if (localFix && localFix.length > 0) {
          setFixtures(localFix);
        }
      }

      setTeamLogos({ ...srvLogos, ...(fixData.teamLogos || {}) });

      // Default selected team
      const teamsList = srvStandings.map((s) => s.team);
      if (urlTeam && teamsList.includes(urlTeam)) {
        setSelectedTeam(urlTeam);
      } else if (teamsList.length > 0) {
        setSelectedTeam(teamsList[0]);
      }
    } catch {
      const localTable = loadBackupTableStateFromSession();
      if (localTable?.standings) setStandings(localTable.standings);
      const localFix = loadFixturesBackupFromStorage();
      if (localFix) setFixtures(localFix);
    } finally {
      setLoading(false);
    }
  }

  // Tournament progress metrics
  const totalMatches = fixtures.length;
  const finishedMatches = fixtures.filter((f) => f.status === "finished").length;
  const tournamentProgressPct = totalMatches > 0 ? Math.round((finishedMatches / totalMatches) * 100) : 0;
  const isTournamentCompleted = totalMatches > 0 && finishedMatches === totalMatches;

  // Active Team calculation
  const currentTeamStanding = useMemo(() => {
    return standings.find((s) => s.team.toLowerCase() === selectedTeam.toLowerCase()) || null;
  }, [standings, selectedTeam]);

  const leaderStanding = standings.length > 0 ? standings[0] : null;
  const fourthStanding = standings.length >= 4 ? standings[3] : standings[standings.length - 1] || null;

  // Selected Team's Fixtures (Remaining & Finished)
  const teamFixtures = useMemo(() => {
    if (!selectedTeam) return [];
    return fixtures.filter(
      (f) =>
        f.homeTeam.toLowerCase() === selectedTeam.toLowerCase() ||
        f.awayTeam.toLowerCase() === selectedTeam.toLowerCase()
    );
  }, [fixtures, selectedTeam]);

  const teamFinishedMatches = useMemo(() => {
    return teamFixtures.filter((f) => f.status === "finished");
  }, [teamFixtures]);

  const teamUpcomingMatches = useMemo(() => {
    return teamFixtures.filter((f) => f.status !== "finished");
  }, [teamFixtures]);

  // Team Form (Last 5 played matches)
  const teamForm = useMemo(() => {
    return teamFinishedMatches.slice(-5).map((m) => {
      const isHome = m.homeTeam.toLowerCase() === selectedTeam.toLowerCase();
      const myScore = isHome ? (m.homeScore ?? 0) : (m.awayScore ?? 0);
      const oppScore = isHome ? (m.awayScore ?? 0) : (m.homeScore ?? 0);
      if (myScore > oppScore) return "W";
      if (myScore === oppScore) return "D";
      return "L";
    });
  }, [teamFinishedMatches, selectedTeam]);

  // Projected Playoff Bracket (Top 4 teams)
  const top4Teams = useMemo(() => {
    return standings.slice(0, 4);
  }, [standings]);

  // Standing Zone Determination
  function getTeamZone(pos: number, totalTeams: number) {
    if (pos <= 4) {
      return {
        label: isTournamentCompleted ? "(Q) Qualified" : pos === 1 ? "Leader / Green Zone" : "Top 4 Green Zone",
        bangla: isTournamentCompleted ? "কোয়ালিফাইড (সেমিফাইনাল)" : "টপ ৪ গ্রিন জোন (কোয়ালিফিকেশন)",
        color: "text-emerald-300",
        border: "border-emerald-400/50",
        bg: "bg-emerald-500/20",
        tag: "(Q)",
        isGreenZone: true,
        status: isTournamentCompleted ? "Qualified" : "Playoff Bound",
      };
    }
    return {
      label: isTournamentCompleted ? "(E) Eliminated" : "Rank 5+ (Outside Zone)",
      bangla: isTournamentCompleted ? "এলিমিনেটেড (বাতিল)" : "গ্রিন জোনের বাইরে (উন্নতি প্রয়োজন)",
      color: "text-rose-300",
      border: "border-rose-500/30",
      bg: "bg-rose-500/10",
      tag: "(E)",
      isGreenZone: false,
      status: isTournamentCompleted ? "Eliminated" : "Outside Playoff",
    };
  }

  return (
    <div className="space-y-8 pb-16">
      {/* ── TOP HERO HEADER: FIFA TOURNAMENT ROADMAP ──────────────────── */}
      <div className="relative overflow-hidden rounded-3xl border border-[#232d45]/70 bg-[#151b2e]/90 backdrop-blur-2xl shadow-[0_20px_50px_rgba(0,0,0,0.65)]">
        {/* Subtle glow border */}
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-indigo-500/50 to-transparent" />
          <div className="absolute bottom-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-[#232d45] to-transparent" />
        </div>

        <div className="relative px-6 py-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2.5">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-blue-600 shadow-xl shadow-indigo-500/25">
                <Trophy className="h-7 w-7 text-white" />
              </div>
              <div>
                <p className="text-[10px] font-extrabold tracking-[0.25em] text-indigo-400 uppercase">
                  Blundersliga Tournament Journey
                </p>
                <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                  Road to Glory &bull; Roadmap
                </h1>
              </div>
            </div>
            <p className="text-xs sm:text-sm text-slate-300 max-w-xl">
              টুর্নামেন্টে প্রতিটি দলের বর্তমান অবস্থান, শিরোপার পথ, প্লে-অফ কোয়ালিফিকেশন এবং পরবর্তী লক্ষ্য জানার সম্পূর্ণ ফিফা রোডম্যাপ।
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={loadData}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#2d3a5a]/70 bg-[#1c2438] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-[#25304a] transition cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              রিফ্রেশ
            </button>

            <Link
              href="/table"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#2d3a5a]/70 bg-[#1c2438] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-[#25304a] transition"
            >
              <Shield className="h-3.5 w-3.5 text-emerald-400" />
              পয়েন্ট টেবিল
            </Link>

            <Link
              href="/fixtures"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#2d3a5a]/70 bg-[#1c2438] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-[#25304a] transition"
            >
              <Calendar className="h-3.5 w-3.5 text-indigo-400" />
              ফিক্সচার
            </Link>

            <button
              type="button"
              onClick={exportTournamentBackupJson}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#2d3a5a]/70 bg-[#1c2438] hover:bg-[#25304a] px-3 py-2 text-xs font-semibold text-slate-300 transition cursor-pointer"
              title="পুরো টুর্নামেন্ট ডাটা ডাউনলোড"
            >
              <Download className="h-3.5 w-3.5" />
              ব্যাকআপ
            </button>
          </div>
        </div>

        {/* ── 3-STAGE TOURNAMENT PROGRESSION STEPPER (FIFA WORLD CUP STYLE) ── */}
        <div className="px-6 pb-6 pt-2 border-t border-[#232d45]/70">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {/* Stage 1: Round Robin League */}
            <div
              className={`rounded-2xl border p-3.5 transition-all ${
                !isTournamentCompleted
                  ? "border-indigo-500/50 bg-[#182138] ring-1 ring-indigo-500/20 shadow-sm"
                  : "border-emerald-500/40 bg-emerald-950/20"
              }`}
            >
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] font-black tracking-widest text-indigo-400 uppercase">
                  Stage 1 &bull; League Phase
                </span>
                {!isTournamentCompleted ? (
                  <span className="rounded-full bg-indigo-500 text-white px-2 py-0.2 text-[9px] font-black uppercase tracking-wider animate-pulse">
                    Live Active
                  </span>
                ) : (
                  <span className="rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2 py-0.2 text-[9px] font-black">
                    Completed ✓
                  </span>
                )}
              </div>
              <h4 className="text-sm font-bold text-white">রাউন্ড রবিন লীগ পর্যায়</h4>
              <p className="text-[11px] text-slate-300 mt-0.5">
                {finishedMatches}/{totalMatches} ম্যাচ সমাপ্ত ({tournamentProgressPct}%)
              </p>
              <div className="mt-2 h-1.5 w-full rounded-full bg-[#101422] overflow-hidden border border-[#232d45]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-blue-400"
                  style={{ width: `${tournamentProgressPct}%` }}
                />
              </div>
            </div>

            {/* Stage 2: Top 4 Playoffs */}
            <div
              className={`rounded-2xl border p-3.5 transition-all ${
                tournamentProgressPct >= 50 && !isTournamentCompleted
                  ? "border-emerald-500/50 bg-[#16242c] ring-1 ring-emerald-500/20"
                  : isTournamentCompleted
                  ? "border-emerald-500/40 bg-emerald-950/20"
                  : "border-[#232d45]/60 bg-[#111624]/60 opacity-80"
              }`}
            >
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] font-black tracking-widest text-emerald-400 uppercase">
                  Stage 2 &bull; Knockouts
                </span>
                <span className="rounded-full bg-[#1c2438] text-slate-300 border border-[#2d3a5a] px-2 py-0.2 text-[9px] font-bold">
                  শীর্ষ ৪ দল
                </span>
              </div>
              <h4 className="text-sm font-bold text-white">সেমিফাইনাল প্লে-অফ</h4>
              <p className="text-[11px] text-emerald-300/80 mt-0.5">
                পয়েন্ট টেবিলের সেরা ৪ দল শিরোপার জন্য লড়বে (#1 vs #4 &bull; #2 vs #3)
              </p>
            </div>

            {/* Stage 3: Grand Final */}
            <div className="rounded-2xl border border-[#232d45]/60 bg-[#111624]/60 p-3.5 opacity-80">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] font-black tracking-widest text-amber-400 uppercase">
                  Stage 3 &bull; Grand Final
                </span>
                <Trophy className="h-3.5 w-3.5 text-amber-400" />
              </div>
              <h4 className="text-sm font-bold text-white">গ্র্যান্ড ফাইনাল ও ট্রফি প্রদান</h4>
              <p className="text-[11px] text-amber-300/80 mt-0.5">
                Blundersliga চ্যাম্পিয়ন মুকুট ও ট্রফি উদযাপন
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* ── INTERACTIVE TEAM SELECTOR BAR ───────────────────────────── */}
      {standings.length > 0 && (
        <div className="rounded-2xl border border-[#232d45]/70 bg-[#151b2e]/90 backdrop-blur-xl p-3.5 shadow-lg">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin">
            <span className="text-xs font-bold text-slate-300 shrink-0 uppercase tracking-wider mr-1">
              আপনার দল বেছে নিন:
            </span>
            {standings.map((s) => {
              const isSelected = selectedTeam.toLowerCase() === s.team.toLowerCase();
              const logo = getTeamLogoUrl(teamLogos, s.team);

              return (
                <button
                  key={s.team}
                  onClick={() => setSelectedTeam(s.team)}
                  className={`flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                    isSelected
                      ? "bg-gradient-to-r from-indigo-500 to-blue-600 text-white shadow-lg shadow-indigo-500/30 scale-105"
                      : "border border-[#283552] bg-[#111624] text-slate-300 hover:bg-[#1a2238] hover:text-white"
                  }`}
                >
                  <span
                    className={`flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-black ${
                      isSelected
                        ? "bg-black/40 text-white"
                        : "bg-[#1f273d] text-slate-300"
                    }`}
                  >
                    {s.pos}
                  </span>
                  <TeamLogo team={s.team} logoUrl={logo} size={20} />
                  <span>{s.team}</span>
                  <span className="text-[10px] font-black text-amber-400">{s.Pts}p</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {loading ? (
        <div className="p-16 text-center text-amber-200">
          <RefreshCw className="h-8 w-8 animate-spin mx-auto text-amber-400 mb-2" />
          <p className="text-sm">রোডম্যাপ বিশ্লেষণ প্রস্তুত হচ্ছে...</p>
        </div>
      ) : standings.length === 0 ? (
        <div className="rounded-3xl border border-amber-900/50 bg-[#0c0a00]/80 p-14 text-center space-y-4">
          <Trophy className="mx-auto h-12 w-12 text-amber-400/50" />
          <h2 className="text-xl font-bold text-white">কোনো টুর্নামেন্ট ডাটা নেই</h2>
          <p className="text-xs sm:text-sm text-amber-200/60 max-w-md mx-auto">
            পয়েন্ট টেবিলে দল যুক্ত করলে স্বয়ংক্রিয়ভাবে রোডম্যাপ ট্র্যাক চালু হবে।
          </p>
          <Link
            href="/table"
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-400 px-5 py-2.5 text-xs font-bold text-slate-950 transition shadow"
          >
            পয়েন্ট টেবিলে যান
          </Link>
        </div>
      ) : (
        <div className="space-y-8">
          {/* ═════════════════════════════════════════════════════════════ */}
          {/* 1. SELECTED TEAM'S PERSONAL ROADMAP & DESTINY CARD            */}
          {/* ═════════════════════════════════════════════════════════════ */}
          {currentTeamStanding && (
            <div className="rounded-3xl border border-[#232d45]/80 bg-[#151b2e]/90 backdrop-blur-2xl shadow-[0_20px_50px_rgba(0,0,0,0.65)] p-6 relative overflow-hidden">
              {/* Subtle top accent gradient */}
              <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-indigo-500 via-sky-400 to-emerald-400" />

              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-6 border-b border-[#232d45]/70">
                {/* Team Brand & Zone */}
                <div className="flex items-center gap-4">
                  <div className="relative">
                    <TeamLogo
                      team={currentTeamStanding.team}
                      logoUrl={getTeamLogoUrl(teamLogos, currentTeamStanding.team)}
                      size={68}
                    />
                    <div className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-blue-600 text-white font-black text-xs shadow-md">
                      #{currentTeamStanding.pos}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-2xl sm:text-3xl font-black text-white">
                        {currentTeamStanding.team}
                      </h2>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider border ${
                          getTeamZone(currentTeamStanding.pos, standings.length).bg
                        } ${getTeamZone(currentTeamStanding.pos, standings.length).color} ${
                          getTeamZone(currentTeamStanding.pos, standings.length).border
                        }`}
                      >
                        {getTeamZone(currentTeamStanding.pos, standings.length).label}
                      </span>
                    </div>

                    <p className="text-xs text-slate-300 mt-1">
                      বর্তমান স্ট্যাটাস: <strong className="text-white">{getTeamZone(currentTeamStanding.pos, standings.length).bangla}</strong>
                    </p>

                    {/* Form badges */}
                    <div className="flex items-center gap-1.5 mt-2">
                      <span className="text-[11px] text-slate-400 font-semibold mr-1">ফর্ম:</span>
                      {teamForm.length === 0 ? (
                        <span className="text-[10px] text-slate-500 italic">কোনো ম্যাচ খেলা হয়নি</span>
                      ) : (
                        teamForm.map((res, i) => (
                          <span
                            key={i}
                            className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-black ${
                              res === "W"
                                ? "bg-emerald-500 text-slate-950"
                                : res === "D"
                                ? "bg-amber-400 text-slate-950"
                                : "bg-rose-500 text-white"
                            }`}
                          >
                            {res}
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                {/* Road to Target / Points Gap Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div className="rounded-2xl border border-[#232d45] bg-[#101422] p-3 text-center">
                    <p className="text-[10px] font-bold text-amber-400 uppercase tracking-wider">
                      পয়েন্ট
                    </p>
                    <p className="text-2xl font-black text-amber-400">{currentTeamStanding.Pts}</p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      {currentTeamStanding.P} ম্যাচ ({currentTeamStanding.W} জয়, {currentTeamStanding.D} ড্র)
                    </p>
                  </div>

                  <div className="rounded-2xl border border-[#232d45] bg-[#101422] p-3 text-center">
                    <p className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider">
                      শীর্ষস্থান ব্যবধান
                    </p>
                    <p className="text-2xl font-black text-emerald-300">
                      {leaderStanding ? (
                        currentTeamStanding.pos === 1 ? (
                          "LEADER"
                        ) : (
                          `-${leaderStanding.Pts - currentTeamStanding.Pts} pts`
                        )
                      ) : (
                        "-"
                      )}
                    </p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      {currentTeamStanding.pos === 1 ? "শীর্ষে অবস্থান" : "১ম স্থানে ওঠার টার্গেট"}
                    </p>
                  </div>

                  <div className="col-span-2 sm:col-span-1 rounded-2xl border border-[#232d45] bg-[#101422] p-3 text-center">
                    <p className="text-[10px] font-bold text-sky-400 uppercase tracking-wider">
                      প্লে-অফ বাফার
                    </p>
                    <p className="text-2xl font-black text-sky-300">
                      {fourthStanding ? (
                        currentTeamStanding.pos <= 4 ? (
                          `+${currentTeamStanding.Pts - fourthStanding.Pts} pts`
                        ) : (
                          `-${fourthStanding.Pts - currentTeamStanding.Pts} pts`
                        )
                      ) : (
                        "-"
                      )}
                    </p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      {currentTeamStanding.pos <= 4 ? "৪র্থ স্থানের চেয়ে এগিয়ে" : "টপ ৪-এ ঢুকতে প্রয়োজন"}
                    </p>
                  </div>
                </div>
              </div>

              {/* ── PATHWAY & REMAINING MATCHES FOR THIS TEAM ───────── */}
              <div className="pt-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Target className="h-4 w-4 text-indigo-400" />
                    <h3 className="text-sm font-extrabold text-white uppercase tracking-wider">
                      পরবর্তী ম্যাচ শিডিউল ও রোডম্যাপ ({teamUpcomingMatches.length} ম্যাচ বাকি)
                    </h3>
                  </div>
                  <Link
                    href={`/fixtures`}
                    className="text-xs font-bold text-indigo-400 hover:text-indigo-300 transition flex items-center gap-1"
                  >
                    <span>সব ফিক্সচার</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                {teamUpcomingMatches.length === 0 ? (
                  <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-center">
                    <CheckCircle2 className="h-6 w-6 text-emerald-400 mx-auto mb-1" />
                    <p className="text-sm font-bold text-white">এই দলের সমস্ত লীগ ম্যাচ খেলা সম্পন্ন হয়েছে!</p>
                    <p className="text-xs text-emerald-300/80 mt-0.5">
                      এখন চূড়ান্ত প্লে-অফ বা শিরোপা নির্ধারণের ফলাফলের অপেক্ষায়।
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {teamUpcomingMatches.map((m) => {
                      const isHome = m.homeTeam.toLowerCase() === selectedTeam.toLowerCase();
                      const opponent = isHome ? m.awayTeam : m.homeTeam;
                      const opponentStanding = standings.find((s) => s.team.toLowerCase() === opponent.toLowerCase());

                      return (
                        <div
                          key={m.id}
                          className="rounded-2xl border border-[#232d45] bg-[#101422] p-3.5 space-y-2 hover:border-indigo-500/40 transition"
                        >
                          <div className="flex items-center justify-between text-[10px] text-slate-400">
                            <span className="font-bold text-indigo-400">
                              MATCHDAY {m.matchday || 1} &bull; {m.leg === 2 ? "2nd Leg" : "1st Leg"}
                            </span>
                            <span className="rounded bg-[#1a2238] border border-[#2d3a5a] px-1.5 py-0.2 font-bold text-slate-300">
                              {isHome ? "HOME" : "AWAY"}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-3 pt-1">
                            <div className="flex items-center gap-2 min-w-0">
                              <TeamLogo
                                team={opponent}
                                logoUrl={getTeamLogoUrl(teamLogos, opponent)}
                                size={28}
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-black text-white truncate" title={opponent}>
                                  vs {opponent}
                                </p>
                                {opponentStanding && (
                                  <span className="text-[10px] text-amber-400 font-bold">
                                    Rank #{opponentStanding.pos} &bull; {opponentStanding.Pts} PTS
                                  </span>
                                )}
                              </div>
                            </div>

                            <Link
                              href={`/squads?team=${encodeURIComponent(opponent)}`}
                              className="rounded-lg bg-[#1a233b] hover:bg-[#232f50] border border-[#2c3b5f] px-2 py-1 text-[10px] font-bold text-indigo-300 transition shrink-0"
                            >
                              স্কোয়াড
                            </Link>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ═════════════════════════════════════════════════════════════ */}
          {/* 2. PROJECTED PLAYOFF BRACKET (TOP 4 TOURNAMENT FINALS)        */}
          {/* ═════════════════════════════════════════════════════════════ */}
          <div className="rounded-3xl border border-[#232d45]/80 bg-[#151b2e]/90 backdrop-blur-2xl shadow-[0_20px_50px_rgba(0,0,0,0.65)] p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#232d45]/70 pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-400 border border-indigo-500/30">
                  <Swords className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-lg font-black text-white flex items-center gap-2">
                    <span>PLAYOFF KNOCKOUT BRACKET</span>
                    <span className="rounded bg-indigo-500/20 text-indigo-300 text-[10px] font-extrabold px-2 py-0.5 uppercase">
                      Projected Top 4
                    </span>
                  </h3>
                  <p className="text-xs text-slate-400">
                    বর্তমান পয়েন্ট টেবিলের শীর্ষ ৪ দলের সম্ভাব্য সেমিফাইনাল ও ফাইনাল ব্র্যাকেট
                  </p>
                </div>
              </div>

              <span className="text-xs text-slate-300 font-bold">
                Playoff Format: #1 vs #4 &bull; #2 vs #3
              </span>
            </div>

            {/* Visual Tournament Bracket Flow */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
              {/* Column 1: Semi-Finals */}
              <div className="space-y-4">
                <p className="text-xs font-black text-indigo-400 uppercase tracking-widest text-center">
                  SEMI-FINALS
                </p>

                {/* SF 1: #1 vs #4 */}
                <div className="rounded-2xl border border-[#283552] bg-[#111624] p-4 space-y-2.5 shadow-md">
                  <div className="flex items-center justify-between text-[10px] font-bold text-slate-400 border-b border-[#232d45] pb-1.5">
                    <span>SEMI-FINAL 1</span>
                    <span className="text-amber-400">#1 Seed vs #4 Seed</span>
                  </div>

                  <div className="space-y-2">
                    {/* Team #1 */}
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-amber-500 text-slate-950 font-black text-[10px] px-1.5 py-0.2">
                          #1
                        </span>
                        <span className="text-xs font-bold text-white">
                          {top4Teams[0]?.team || "TBD #1 Seed"}
                        </span>
                      </div>
                      <span className="text-xs font-black text-amber-400">
                        {top4Teams[0]?.Pts ? `${top4Teams[0].Pts} pts` : "-"}
                      </span>
                    </div>

                    <div className="h-px bg-[#232d45]" />

                    {/* Team #4 */}
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-[#1e273e] text-slate-300 font-black text-[10px] px-1.5 py-0.2">
                          #4
                        </span>
                        <span className="text-xs font-bold text-white">
                          {top4Teams[3]?.team || "TBD #4 Seed"}
                        </span>
                      </div>
                      <span className="text-xs font-black text-amber-400">
                        {top4Teams[3]?.Pts ? `${top4Teams[3].Pts} pts` : "-"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* SF 2: #2 vs #3 */}
                <div className="rounded-2xl border border-[#283552] bg-[#111624] p-4 space-y-2.5 shadow-md">
                  <div className="flex items-center justify-between text-[10px] font-bold text-slate-400 border-b border-[#232d45] pb-1.5">
                    <span>SEMI-FINAL 2</span>
                    <span className="text-emerald-400">#2 Seed vs #3 Seed</span>
                  </div>

                  <div className="space-y-2">
                    {/* Team #2 */}
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-emerald-500 text-slate-950 font-black text-[10px] px-1.5 py-0.2">
                          #2
                        </span>
                        <span className="text-xs font-bold text-white">
                          {top4Teams[1]?.team || "TBD #2 Seed"}
                        </span>
                      </div>
                      <span className="text-xs font-black text-emerald-400">
                        {top4Teams[1]?.Pts ? `${top4Teams[1].Pts} pts` : "-"}
                      </span>
                    </div>

                    <div className="h-px bg-[#232d45]" />

                    {/* Team #3 */}
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-[#1e273e] text-slate-300 font-black text-[10px] px-1.5 py-0.2">
                          #3
                        </span>
                        <span className="text-xs font-bold text-white">
                          {top4Teams[2]?.team || "TBD #3 Seed"}
                        </span>
                      </div>
                      <span className="text-xs font-black text-emerald-400">
                        {top4Teams[2]?.Pts ? `${top4Teams[2].Pts} pts` : "-"}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Column 2: Final Match */}
              <div className="space-y-3">
                <p className="text-xs font-black text-amber-400 uppercase tracking-widest text-center">
                  GRAND FINAL
                </p>

                <div className="rounded-3xl border border-[#3b476b] bg-[#121727] p-5 space-y-4 shadow-2xl relative">
                  <div className="text-center space-y-1">
                    <span className="rounded-full bg-amber-400 text-slate-950 px-3 py-0.5 text-[10px] font-black uppercase tracking-widest shadow-sm">
                      CHAMPIONSHIP MATCH
                    </span>
                    <h4 className="text-sm font-black text-white mt-1">Blundersliga Grand Final</h4>
                  </div>

                  <div className="flex items-center justify-between gap-3 py-2">
                    <div className="flex-1 text-center space-y-1">
                      <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 text-xs font-black">
                        SF1
                      </div>
                      <p className="text-xs font-bold text-white">Winner SF 1</p>
                    </div>

                    <span className="text-amber-400 font-black text-sm">VS</span>

                    <div className="flex-1 text-center space-y-1">
                      <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 text-xs font-black">
                        SF2
                      </div>
                      <p className="text-xs font-bold text-white">Winner SF 2</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Column 3: The Trophy Coronation */}
              <div className="flex flex-col items-center justify-center text-center p-6 rounded-3xl border border-[#2d3a5a] bg-[#121727] space-y-3">
                <div className="relative">
                  <div className="absolute -inset-2 rounded-full bg-amber-500/20 blur-lg animate-pulse" />
                  <div className="relative flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br from-amber-400 to-yellow-600 shadow-xl shadow-amber-500/30">
                    <Trophy className="h-10 w-10 text-slate-950" />
                  </div>
                </div>

                <div className="space-y-1">
                  <p className="text-[10px] font-black tracking-widest text-amber-400 uppercase">
                    THE ULTIMATE PRIZE
                  </p>
                  <h4 className="text-base font-black text-white">
                    BLUNDERSLIGA CHAMPION
                  </h4>
                  <p className="text-xs text-slate-300 max-w-[200px] mx-auto">
                    শিরোপা, গৌরব ও কিংবদন্তি হয়ে ওঠার চূড়ান্ত লড়াই!
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* ═════════════════════════════════════════════════════════════ */}
          {/* 3. PERFORMANCE GRAPH & WIN PERCENTAGE ANALYTICS               */}
          {/* ═════════════════════════════════════════════════════════════ */}
          <TeamPerformanceGraph
            standings={standings}
            teamLogos={teamLogos}
            selectedTeam={selectedTeam}
            onSelectTeam={(t) => setSelectedTeam(t)}
          />

          {/* ═════════════════════════════════════════════════════════════ */}
          {/* 4. TIER-BY-TIER STANDING OVERVIEW (ALL TEAMS STATUS)           */}
          {/* ═════════════════════════════════════════════════════════════ */}
          <div className="rounded-3xl border border-[#232d45]/80 bg-[#151b2e]/90 backdrop-blur-2xl shadow-[0_20px_50px_rgba(0,0,0,0.65)] p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#232d45]/70 pb-3">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-indigo-400" />
                <h3 className="text-base font-black text-white uppercase tracking-wider">
                  সমস্ত দলের বর্তমান অবস্থান ও রোডম্যাপ টায়ার
                </h3>
              </div>
              <Link
                href="/table"
                className="text-xs font-bold text-indigo-300 hover:text-white transition"
              >
                বিস্তারিত পয়েন্ট টেবিল &rarr;
              </Link>
            </div>

            <div className="space-y-2.5">
              {standings.map((teamRow, idx) => {
                const zone = getTeamZone(teamRow.pos, standings.length);
                const logo = getTeamLogoUrl(teamLogos, teamRow.team);
                const isSelected = selectedTeam.toLowerCase() === teamRow.team.toLowerCase();
                const isTop4 = teamRow.pos <= 4;

                const card = (
                  <div
                    key={teamRow.team}
                    onClick={() => setSelectedTeam(teamRow.team)}
                    className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl border transition cursor-pointer ${
                      isSelected
                        ? "border-indigo-400 bg-indigo-500/15 shadow-lg"
                        : isTop4
                        ? "border-l-4 border-l-emerald-400 border-[#232d45] bg-[#172034]/70 hover:bg-[#1c273e]"
                        : "border-l-4 border-l-transparent border-[#20273a] bg-[#111624]/60 hover:bg-[#161d2f]"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`flex h-7 w-7 items-center justify-center rounded-xl text-xs font-black shrink-0 ${
                          teamRow.pos === 1
                            ? "bg-amber-400 text-slate-950 font-black shadow-md shadow-amber-500/20"
                            : teamRow.pos <= 4
                            ? "bg-[#1f2f3d] text-emerald-300 border border-emerald-500/30"
                            : "bg-[#1c2438] text-slate-400"
                        }`}
                      >
                        {teamRow.pos}
                      </span>

                      <TeamLogo team={teamRow.team} logoUrl={logo} size={36} />

                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-black text-white truncate">
                            {teamRow.team}
                          </p>
                          <span
                            className={`rounded px-1.5 py-0.2 text-[9px] font-black uppercase border ${zone.bg} ${zone.color} ${zone.border}`}
                          >
                            {zone.label}
                          </span>
                        </div>
                        <p className="text-[11px] text-white/50">
                          {teamRow.P} ম্যাচ &bull; {teamRow.W} জয় &bull; {teamRow.D} ড্র &bull; GD: {teamRow.GD > 0 ? `+${teamRow.GD}` : teamRow.GD}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                      <div className="text-right">
                        <p className="text-sm font-black text-amber-300">{teamRow.Pts} PTS</p>
                        <p className="text-[10px] text-emerald-300/70 font-semibold">{zone.bangla}</p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <Link
                          href={`/squads?team=${encodeURIComponent(teamRow.team)}`}
                          onClick={(e) => e.stopPropagation()}
                          className="rounded-lg bg-emerald-950/80 hover:bg-emerald-800 border border-emerald-700/60 px-2.5 py-1 text-xs font-bold text-emerald-300 transition"
                        >
                          স্কোয়াড
                        </Link>
                      </div>
                    </div>
                  </div>
                );

                if (idx === 3 && standings.length > 4) {
                  return (
                    <div key={`group-${teamRow.team}`} className="space-y-2.5">
                      {card}
                      <div className="py-2 text-center">
                        <div className="flex items-center justify-center gap-3 text-[10px] font-black uppercase tracking-widest text-emerald-400">
                          <span className="h-px bg-gradient-to-r from-transparent via-emerald-500/40 to-emerald-500/10 flex-1" />
                          <span className="flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30">
                            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                            <span>▲ TOP 4 GREEN ZONE (প্লে-অফ কোয়ালিফিকেশন সীমা) ▲</span>
                          </span>
                          <span className="h-px bg-gradient-to-l from-transparent via-emerald-500/40 to-emerald-500/10 flex-1" />
                        </div>
                      </div>
                    </div>
                  );
                }

                return card;
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
