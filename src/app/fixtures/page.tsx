"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Calendar,
  RefreshCw,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Trophy,
  Clock,
  Download,
  Trash2,
  Plus,
  Pencil,
  X,
  ChevronDown,
  ChevronUp,
  Swords,
  BarChart3,
  Shield,
  Users,
  TrendingUp,
} from "lucide-react";
import { TeamLogo, getTeamLogoUrl } from "@/components/TeamLogo";
import { AdminAuthModal } from "@/components/AdminAuthModal";
import {
  exportTournamentBackupJson,
  loadFixturesBackupFromStorage,
  saveFixturesBackupToStorage,
} from "@/lib/client-session-backup";
import { FixtureRecord, TeamLogoMap, TeamStanding } from "@/lib/types";

export default function FixturesPage() {
  const [fixtures, setFixtures] = useState<FixtureRecord[]>([]);
  const [standings, setStandings] = useState<TeamStanding[]>([]);
  const [teamLogos, setTeamLogos] = useState<TeamLogoMap>({});
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<{ text: string; type: "success" | "error" } | null>(null);

  // Modals state
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authPendingAction, setAuthPendingAction] = useState<"create" | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createMode, setCreateMode] = useState<"table" | "custom" | "single">("table");

  // Expanded matchday accordion state
  const [expandedMatchdays, setExpandedMatchdays] = useState<Set<number>>(new Set());

  // Create Fixtures Form State
  const [includeSecondLeg, setIncludeSecondLeg] = useState(true);
  const [customTeamsText, setCustomTeamsText] = useState("");

  // Single Match Form State
  const [singleHome, setSingleHome] = useState("");
  const [singleAway, setSingleAway] = useState("");
  const [singleMatchday, setSingleMatchday] = useState(1);
  const [singleLeg, setSingleLeg] = useState<1 | 2>(1);

  // Record Result Modal State
  const [resultTarget, setResultTarget] = useState<FixtureRecord | null>(null);
  const [resultHomeScore, setResultHomeScore] = useState<number>(0);
  const [resultAwayScore, setResultAwayScore] = useState<number>(0);
  const [resultUpdateTable, setResultUpdateTable] = useState(true);

  useEffect(() => {
    loadData();
    checkAdmin();
  }, []);

  async function checkAdmin() {
    try {
      const res = await fetch("/api/auth");
      const data = await res.json();
      setIsAdmin(Boolean(data.isAdmin));
    } catch {
      setIsAdmin(false);
    }
  }

  async function loadData() {
    setLoading(true);
    try {
      const res = await fetch("/api/fixtures", { cache: "no-store" });
      const data = await res.json();
      const srvFixtures: FixtureRecord[] = data.fixtures || [];
      const srvStandings: TeamStanding[] = data.standings || [];
      const srvLogos: TeamLogoMap = data.teamLogos || {};

      if (srvFixtures.length > 0) {
        setFixtures(srvFixtures);
        saveFixturesBackupToStorage(srvFixtures);
        // Auto-expand first matchday
        const firstMd = Math.min(...srvFixtures.map((f) => f.matchday || 1));
        setExpandedMatchdays(new Set([firstMd]));
      } else {
        const localFixtures = loadFixturesBackupFromStorage();
        if (localFixtures && localFixtures.length > 0) {
          setFixtures(localFixtures);
          const firstMd = Math.min(...localFixtures.map((f) => f.matchday || 1));
          setExpandedMatchdays(new Set([firstMd]));
          if (isAdmin) {
            fetch("/api/fixtures", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "sync_backup", fixtures: localFixtures }),
            }).catch(() => {});
          }
        } else {
          setFixtures([]);
        }
      }

      setStandings(srvStandings);
      setTeamLogos(srvLogos);
    } catch {
      const localFixtures = loadFixturesBackupFromStorage();
      if (localFixtures && localFixtures.length > 0) {
        setFixtures(localFixtures);
      } else {
        setMsg({ text: "ফিক্সচার লোড করা যায়নি।", type: "error" });
      }
    } finally {
      setLoading(false);
    }
  }

  function toggleMatchday(md: number) {
    setExpandedMatchdays((prev) => {
      const next = new Set(prev);
      if (next.has(md)) next.delete(md);
      else next.add(md);
      return next;
    });
  }

  function expandAll() {
    const allMds = Array.from(new Set(fixtures.map((f) => f.matchday || 1)));
    setExpandedMatchdays(new Set(allMds));
  }

  function collapseAll() {
    setExpandedMatchdays(new Set());
  }

  function handleOpenCreateModal() {
    if (!isAdmin) {
      setAuthPendingAction("create");
      setShowAuthModal(true);
      return;
    }
    setShowCreateModal(true);
  }

  async function handleGenerateFromTable() {
    if (standings.length < 2) {
      setMsg({
        text: "পয়েন্ট টেবিলে কমপক্ষে ২টি দল থাকতে হবে। অথবা 'কাস্টম দল দিয়ে তৈরি' অপশনটি ব্যবহার করুন।",
        type: "error",
      });
      return;
    }
    setSubmitting(true);
    setMsg(null);
    try {
      const res = await fetch("/api/fixtures", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate_round_robin", includeSecondLeg }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setFixtures(data.fixtures);
      saveFixturesBackupToStorage(data.fixtures);
      setShowCreateModal(false);
      setMsg({ text: data.message, type: "success" });
      const firstMd = Math.min(...(data.fixtures as FixtureRecord[]).map((f) => f.matchday || 1));
      setExpandedMatchdays(new Set([firstMd]));
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : "Error generating fixtures", type: "error" });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGenerateFromCustom() {
    const rawLines = customTeamsText
      .split(/[\n,]+/)
      .map((t) => t.trim())
      .filter((t) => t.length > 0);
    const uniqueTeams = Array.from(new Set(rawLines));
    if (uniqueTeams.length < 2) {
      setMsg({ text: "কমপক্ষে ২টি দলের নাম লিখুন (কমা বা নতুন লাইন দিয়ে আলাদা করুন)।", type: "error" });
      return;
    }
    setSubmitting(true);
    setMsg(null);
    try {
      const res = await fetch("/api/fixtures", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate_round_robin", teams: uniqueTeams, includeSecondLeg }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setFixtures(data.fixtures);
      saveFixturesBackupToStorage(data.fixtures);
      setShowCreateModal(false);
      setMsg({ text: data.message, type: "success" });
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : "Error generating fixtures", type: "error" });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddSingleMatch() {
    if (!singleHome.trim() || !singleAway.trim()) {
      setMsg({ text: "উভয় দলের নাম পূরণ করুন।", type: "error" });
      return;
    }
    setSubmitting(true);
    setMsg(null);
    try {
      const res = await fetch("/api/fixtures", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_fixture",
          homeTeam: singleHome.trim(),
          awayTeam: singleAway.trim(),
          matchday: singleMatchday,
          leg: singleLeg,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setFixtures(data.fixtures);
      saveFixturesBackupToStorage(data.fixtures);
      setShowCreateModal(false);
      setSingleHome("");
      setSingleAway("");
      setMsg({ text: data.message, type: "success" });
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : "Error adding match", type: "error" });
    } finally {
      setSubmitting(false);
    }
  }

  function handleOpenResultModal(fixture: FixtureRecord) {
    if (!isAdmin) {
      setShowAuthModal(true);
      return;
    }
    setResultTarget(fixture);
    setResultHomeScore(fixture.homeScore ?? 0);
    setResultAwayScore(fixture.awayScore ?? 0);
    setResultUpdateTable(true);
  }

  async function handleSaveResult() {
    if (!resultTarget) return;
    setSubmitting(true);
    setMsg(null);
    try {
      const res = await fetch("/api/fixtures", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "record_result",
          fixtureId: resultTarget.id,
          homeScore: resultHomeScore,
          awayScore: resultAwayScore,
          updateTable: resultUpdateTable,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setFixtures(data.fixtures);
      saveFixturesBackupToStorage(data.fixtures);
      setResultTarget(null);
      setMsg({ text: data.message, type: "success" });
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : "Error recording result", type: "error" });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteFixture(id: string) {
    if (!isAdmin) { setShowAuthModal(true); return; }
    if (!window.confirm("আপনি কি নিশ্চিত এই ফিক্সচারটি ডিলিট করতে চান?")) return;
    try {
      const res = await fetch("/api/fixtures", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_fixture", fixtureId: id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setFixtures(data.fixtures);
      saveFixturesBackupToStorage(data.fixtures);
      setMsg({ text: "ফিক্সচারটি মুছে ফেলা হয়েছে।", type: "success" });
    } catch {
      setMsg({ text: "ডিলিট করতে সমস্যা হয়েছে।", type: "error" });
    }
  }

  async function handleClearAll() {
    if (!isAdmin) { setShowAuthModal(true); return; }
    if (!window.confirm("সতর্কতা: সব ফিক্সচার একসাথে মুছে ফেলতে চান?")) return;
    try {
      const res = await fetch("/api/fixtures", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "clear_all" }),
      });
      const data = await res.json();
      setFixtures(data.fixtures || []);
      saveFixturesBackupToStorage(data.fixtures || []);
      setMsg({ text: "সব ফিক্সচার মুছে ফেলা হয়েছে।", type: "success" });
    } catch {
      setMsg({ text: "ফিক্সচার মুছতে সমস্যা হয়েছে।", type: "error" });
    }
  }

  // Group fixtures by matchday
  const matchdays = Array.from(new Set(fixtures.map((f) => f.matchday || 1))).sort((a, b) => a - b);
  const totalFinished = fixtures.filter((f) => f.status === "finished").length;
  const totalScheduled = fixtures.length - totalFinished;

  // Outcome helper for finished matches
  function getOutcome(f: FixtureRecord): "home" | "away" | "draw" | null {
    if (f.status !== "finished" || f.homeScore == null || f.awayScore == null) return null;
    if (f.homeScore > f.awayScore) return "home";
    if (f.awayScore > f.homeScore) return "away";
    return "draw";
  }

  return (
    <div className="space-y-6 pb-12">
      {/* ── TOP HERO HEADER ─────────────────────────────────────────── */}
      <div className="relative overflow-hidden rounded-3xl border border-[#232d45]/70 bg-[#151b2e]/90 backdrop-blur-2xl shadow-[0_20px_50px_rgba(0,0,0,0.65)]">
        {/* Subtle glow border top & bottom */}
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-indigo-500/50 to-transparent" />
          <div className="absolute bottom-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-[#232d45] to-transparent" />
        </div>

        <div className="relative px-6 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          {/* Left: title + stats */}
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-blue-600 shadow-lg shadow-indigo-500/25">
                <Trophy className="h-6 w-6 text-white" />
              </div>
              <div>
                <p className="text-[10px] font-extrabold tracking-[0.25em] text-indigo-400 uppercase">
                  Blundersliga &bull; Match Schedule
                </p>
                <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight leading-tight">
                  Fixtures &amp; Results
                </h1>
              </div>
            </div>

            {/* Stats pills */}
            {fixtures.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex items-center gap-1.5 rounded-full border border-[#283552] bg-[#1a2238] px-3 py-1 text-xs font-bold text-slate-300">
                  <BarChart3 className="h-3 w-3 text-indigo-400" />
                  {fixtures.length} ম্যাচ মোট
                </span>
                <span className="flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  {totalFinished} সমাপ্ত
                </span>
                <span className="flex items-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-500/10 px-3 py-1 text-xs font-bold text-sky-300">
                  <Clock className="h-3 w-3" />
                  {totalScheduled} বাকি
                </span>
                <span className="flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-bold text-amber-300">
                  <Calendar className="h-3 w-3" />
                  {matchdays.length} ম্যাচডে
                </span>
              </div>
            )}
          </div>

          {/* Right: action buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={loadData}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#2d3a5a]/70 bg-[#1c2438] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-[#25304a] transition cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              রিফ্রেশ
            </button>

            {isAdmin && (
              <button
                onClick={handleOpenCreateModal}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 px-4 py-2 text-xs font-extrabold text-slate-950 transition cursor-pointer shadow-lg shadow-emerald-500/25"
              >
                <Sparkles className="h-4 w-4" />
                + ফিক্সচার তৈরি
              </button>
            )}

            {isAdmin && fixtures.length > 0 && (
              <button
                onClick={handleClearAll}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-800/60 bg-rose-950/40 px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-900/60 transition cursor-pointer"
                title="সব ফিক্সচার মুছুন"
              >
                <Trash2 className="h-3.5 w-3.5" />
                ক্লিয়ার
              </button>
            )}

            <Link
              href="/table"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#2d3a5a]/70 bg-[#1c2438] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-[#25304a] transition"
            >
              <Shield className="h-3.5 w-3.5 text-emerald-400" />
              পয়েন্ট টেবিল
            </Link>

            <Link
              href="/roadmap"
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 px-3.5 py-2 text-xs font-bold text-amber-300 transition shadow-sm"
            >
              <TrendingUp className="h-3.5 w-3.5 text-amber-400" />
              রোডম্যাপ
            </Link>

            <Link
              href="/squads"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#2d3a5a]/70 bg-[#1c2438] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-[#25304a] transition"
            >
              <Users className="h-3.5 w-3.5 text-indigo-400" />
              স্কোয়াড
            </Link>

            <button
              type="button"
              onClick={exportTournamentBackupJson}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#2d3a5a]/70 bg-[#1c2438] hover:bg-[#25304a] px-3.5 py-2 text-xs font-semibold text-slate-300 transition cursor-pointer"
              title="ডাটা ব্যাকআপ ডাউনলোড"
            >
              <Download className="h-3.5 w-3.5" />
              ব্যাকআপ
            </button>
          </div>
        </div>

        {/* Progress bar */}
        {fixtures.length > 0 && (
          <div className="px-6 pb-5">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10px] font-bold text-slate-400 tracking-widest uppercase">
                Tournament Progress
              </span>
              <span className="text-[10px] font-extrabold text-emerald-400">
                {Math.round((totalFinished / fixtures.length) * 100)}%
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#101422] overflow-hidden border border-[#232d45]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-emerald-400 to-teal-300 transition-all duration-700"
                style={{ width: `${(totalFinished / fixtures.length) * 100}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* ── MESSAGE BANNER ───────────────────────────────────────────── */}
      {msg && (
        <div
          className={`flex items-center gap-2.5 rounded-2xl border p-4 text-sm ${
            msg.type === "success"
              ? "border-emerald-500/40 bg-emerald-950/50 text-emerald-200"
              : "border-rose-500/40 bg-rose-950/40 text-rose-200"
          }`}
        >
          {msg.type === "success" ? (
            <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="h-5 w-5 text-rose-400 shrink-0" />
          )}
          <span>{msg.text}</span>
          <button onClick={() => setMsg(null)} className="ml-auto text-current/60 hover:text-current transition">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* ── LOADING ──────────────────────────────────────────────────── */}
      {loading ? (
        <div className="flex flex-col items-center justify-center gap-3 py-24">
          <Loader2 className="h-10 w-10 animate-spin text-amber-400" />
          <p className="text-sm font-medium text-amber-200/70">ফিক্সচার লোড হচ্ছে...</p>
        </div>
      ) : fixtures.length === 0 ? (
        /* ── EMPTY STATE ─────────────────────────────────────────────── */
        <div className="rounded-3xl border border-[#232d45]/70 bg-[#151b2e]/90 backdrop-blur-xl p-14 text-center space-y-5 shadow-2xl">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-3xl bg-indigo-500/10 border border-indigo-500/20 shadow-inner">
            <Trophy className="h-10 w-10 text-indigo-400" />
          </div>
          <div className="space-y-2">
            <h2 className="text-2xl font-black text-white">কোনো ফিক্সচার তৈরি হয়নি</h2>
            <p className="text-sm text-slate-400 max-w-sm mx-auto">
              পয়েন্ট টেবিলের দলগুলো থেকে অথবা কাস্টম দল দিয়ে সম্পূর্ণ টুর্নামেন্টের রাউন্ড রবিন ফিক্সচার তৈরি করুন।
            </p>
          </div>
          {isAdmin && (
            <button
              onClick={handleOpenCreateModal}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 px-7 py-3.5 text-sm font-extrabold text-slate-950 transition cursor-pointer shadow-xl shadow-emerald-500/25"
            >
              <Sparkles className="h-4 w-4" />
              ফিক্সচার তৈরি করুন
            </button>
          )}
        </div>
      ) : (
        /* ── MATCHDAY ACCORDION ──────────────────────────────────────── */
        <div className="space-y-4">
          {/* Expand / Collapse all */}
          <div className="flex items-center justify-between px-1">
            <p className="text-xs text-amber-300/60 font-semibold tracking-widest uppercase">
              {matchdays.length} Matchday{matchdays.length !== 1 ? "s" : ""}
            </p>
            <div className="flex items-center gap-2">
              <button
                onClick={expandAll}
                className="text-[11px] font-bold text-amber-400/70 hover:text-amber-300 transition cursor-pointer"
              >
                সব খুলুন
              </button>
              <span className="text-amber-700">·</span>
              <button
                onClick={collapseAll}
                className="text-[11px] font-bold text-amber-400/70 hover:text-amber-300 transition cursor-pointer"
              >
                সব বন্ধ করুন
              </button>
            </div>
          </div>

          {matchdays.map((md) => {
            const mdFixtures = fixtures.filter((f) => (f.matchday || 1) === md);
            const mdFinished = mdFixtures.filter((f) => f.status === "finished").length;
            const isExpanded = expandedMatchdays.has(md);
            const allDone = mdFinished === mdFixtures.length;

            return (
              <div
                key={md}
                className="overflow-hidden rounded-2xl border border-[#232d45]/70 bg-[#151b2e]/90 backdrop-blur-xl shadow-lg transition-all"
                style={{
                  boxShadow: isExpanded
                    ? "0 10px 30px rgba(0,0,0,0.5), 0 0 20px rgba(99,102,241,0.08)"
                    : "0 4px 15px rgba(0,0,0,0.4)",
                }}
              >
                {/* Matchday Header — click to toggle */}
                <button
                  onClick={() => toggleMatchday(md)}
                  className="w-full flex items-center justify-between px-5 py-4 cursor-pointer group hover:bg-[#1b233a]/60 transition"
                >
                  <div className="flex items-center gap-4">
                    {/* Matchday number badge */}
                    <div
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl font-black text-lg shadow-md"
                      style={{
                        background: allDone
                          ? "linear-gradient(135deg, #10b981, #059669)"
                          : "linear-gradient(135deg, #3b82f6, #1d4ed8)",
                        color: "#ffffff",
                        boxShadow: allDone ? "0 4px 14px rgba(16,185,129,0.3)" : "0 4px 14px rgba(59,130,246,0.3)",
                      }}
                    >
                      {md}
                    </div>

                    <div className="text-left">
                      <p className="text-[10px] font-extrabold tracking-[0.2em] text-indigo-400 uppercase">
                        Matchday
                      </p>
                      <h3 className="text-xl font-black text-white group-hover:text-indigo-200 transition tracking-wide">
                        ROUND {md}
                      </h3>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    {/* Progress mini */}
                    <div className="hidden sm:flex flex-col items-end gap-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-white">
                          {mdFinished}/{mdFixtures.length}
                        </span>
                        {allDone ? (
                          <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold text-emerald-300 tracking-wider">
                            DONE ✓
                          </span>
                        ) : (
                          <span className="rounded-full border border-[#2d3a5a] bg-[#1a2238] px-2 py-0.5 text-[10px] font-extrabold text-slate-300">
                            IN PROGRESS
                          </span>
                        )}
                      </div>
                      <div className="w-24 h-1 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${(mdFinished / mdFixtures.length) * 100}%`,
                            background: allDone
                              ? "linear-gradient(90deg,#34d399,#10b981)"
                              : "linear-gradient(90deg,#6366f1,#3b82f6)",
                          }}
                        />
                      </div>
                    </div>

                    <div
                      className="flex h-8 w-8 items-center justify-center rounded-xl border transition"
                      style={{
                        borderColor: isExpanded ? "rgba(99,102,241,0.5)" : "rgba(255,255,255,0.08)",
                        background: isExpanded ? "rgba(99,102,241,0.15)" : "transparent",
                      }}
                    >
                      {isExpanded ? (
                        <ChevronUp className="h-4 w-4 text-indigo-400" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-white/50 group-hover:text-indigo-400 transition" />
                      )}
                    </div>
                  </div>
                </button>

                {/* Matchday Content */}
                {isExpanded && (
                  <div className="px-4 pb-5 space-y-3">
                    {/* Dark Divider */}
                    <div className="h-px bg-[#232d45]/70 mb-4" />

                    {mdFixtures.map((f, idx) => {
                      const homeLogo = getTeamLogoUrl(teamLogos, f.homeTeam);
                      const awayLogo = getTeamLogoUrl(teamLogos, f.awayTeam);
                      const isFinished = f.status === "finished";
                      const outcome = getOutcome(f);

                      return (
                        <div
                          key={f.id}
                          className="group relative overflow-hidden rounded-2xl border border-[#232d45]/80 bg-[#121727]/90 hover:bg-[#161d31] transition-all duration-200 shadow-sm"
                        >
                          {/* Match status ribbon */}
                          <div
                            className="absolute top-0 left-0 bottom-0 w-1 rounded-l-2xl"
                            style={{
                              background: isFinished
                                ? "linear-gradient(180deg,#10b981,#059669)"
                                : "linear-gradient(180deg,#6366f1,#3b82f6)",
                            }}
                          />

                          <div className="pl-4 pr-3 py-3.5">
                            {/* Top meta row */}
                            <div className="flex items-center justify-between mb-3">
                              <div className="flex items-center gap-2">
                                <span className="text-[10px] font-extrabold tracking-widest text-slate-400 uppercase">
                                  Match {idx + 1}
                                </span>
                                <span
                                  className={`rounded-md border px-2 py-0.5 text-[9px] font-extrabold tracking-wider uppercase ${
                                    f.leg === 2
                                      ? "border-violet-500/40 bg-violet-500/10 text-violet-300"
                                      : "border-sky-500/40 bg-sky-500/10 text-sky-300"
                                  }`}
                                >
                                  {f.leg === 2 ? "2nd Leg ↩" : "1st Leg →"}
                                </span>
                              </div>

                              <div className="flex items-center gap-2">
                                {isFinished ? (
                                  <span className="flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[9px] font-extrabold text-emerald-300 tracking-wider">
                                    <CheckCircle2 className="h-2.5 w-2.5" /> FULL TIME
                                  </span>
                                ) : (
                                  <span className="flex items-center gap-1.5 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 text-[9px] font-extrabold text-indigo-300 tracking-wider">
                                    <span className="h-1.5 w-1.5 rounded-full bg-indigo-400 animate-pulse" />
                                    UPCOMING
                                  </span>
                                )}

                                {isAdmin && (
                                  <button
                                    onClick={() => handleDeleteFixture(f.id)}
                                    className="opacity-0 group-hover:opacity-100 transition p-1 rounded-lg text-rose-400/70 hover:text-rose-300 hover:bg-rose-950/60"
                                    title="ডিলিট করুন"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Main match card: Home — Score/VS — Away */}
                            <div className="flex items-center gap-2 sm:gap-4">
                              {/* Home team */}
                              <div
                                className={`flex-1 flex items-center gap-2.5 sm:gap-3 min-w-0 rounded-xl px-3 py-2.5 transition border ${
                                  outcome === "home"
                                    ? "bg-emerald-500/10 border-emerald-500/30"
                                    : outcome === "draw"
                                    ? "bg-amber-500/5 border-amber-500/20"
                                    : "bg-[#182035]/50 border-transparent hover:border-[#283552]"
                                }`}
                              >
                                <TeamLogo team={f.homeTeam} logoUrl={homeLogo} size={40} />
                                <div className="min-w-0">
                                  <Link
                                    href={`/squads?team=${encodeURIComponent(f.homeTeam)}`}
                                    className="font-extrabold text-sm leading-tight text-white hover:text-indigo-300 transition truncate block"
                                    title={`View ${f.homeTeam} squad`}
                                  >
                                    {f.homeTeam}
                                  </Link>
                                  <p className="text-[10px] font-semibold text-slate-400 mt-0.5 uppercase tracking-wider">
                                    Home
                                  </p>
                                </div>
                                {outcome === "home" && (
                                  <span className="ml-auto shrink-0 text-[9px] font-black text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 rounded px-1.5 py-0.5 tracking-wider">
                                    WIN
                                  </span>
                                )}
                              </div>

                              {/* Score / VS badge */}
                              <div className="shrink-0 flex flex-col items-center justify-center">
                                {isFinished ? (
                                  <div className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1c243c] border border-[#2e3b5e] shadow-md min-w-[76px] justify-center">
                                    <span className="text-xl font-black text-white tabular-nums">
                                      {f.homeScore}
                                    </span>
                                    <span className="text-slate-400 font-black text-sm mx-0.5">-</span>
                                    <span className="text-xl font-black text-white tabular-nums">
                                      {f.awayScore}
                                    </span>
                                  </div>
                                ) : (
                                  <div className="flex flex-col items-center justify-center px-3 py-1.5 rounded-xl bg-[#1c243c]/80 border border-[#2b3754] text-center min-w-[65px]">
                                    <span className="text-xs font-black text-indigo-300 tracking-wider">
                                      VS
                                    </span>
                                  </div>
                                )}
                                {outcome === "draw" && (
                                  <span className="mt-1 text-[8px] font-black text-amber-400 tracking-widest">
                                    DRAW
                                  </span>
                                )}
                              </div>

                              {/* Away team */}
                              <div
                                className={`flex-1 flex items-center justify-end gap-2.5 sm:gap-3 min-w-0 rounded-xl px-3 py-2.5 transition border text-right ${
                                  outcome === "away"
                                    ? "bg-emerald-500/10 border-emerald-500/30"
                                    : outcome === "draw"
                                    ? "bg-amber-500/5 border-amber-500/20"
                                    : "bg-[#182035]/50 border-transparent hover:border-[#283552]"
                                }`}
                              >
                                {outcome === "away" && (
                                  <span className="mr-auto shrink-0 text-[9px] font-black text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 rounded px-1.5 py-0.5 tracking-wider">
                                    WIN
                                  </span>
                                )}
                                <div className="min-w-0">
                                  <Link
                                    href={`/squads?team=${encodeURIComponent(f.awayTeam)}`}
                                    className="font-extrabold text-sm leading-tight text-white hover:text-indigo-300 transition truncate block"
                                    title={`View ${f.awayTeam} squad`}
                                  >
                                    {f.awayTeam}
                                  </Link>
                                  <p className="text-[10px] font-semibold text-slate-400 mt-0.5 uppercase tracking-wider">
                                    Away
                                  </p>
                                </div>
                                <TeamLogo team={f.awayTeam} logoUrl={awayLogo} size={40} />
                              </div>
                            </div>

                            {/* Admin: record result button */}
                            {isAdmin && (
                              <div className="mt-3 flex justify-center">
                                <button
                                  onClick={() => handleOpenResultModal(f)}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#2d3a5a]/80 bg-[#1a2238] hover:bg-[#232d48] px-3.5 py-1.5 text-xs font-bold text-slate-200 transition cursor-pointer"
                                >
                                  <Pencil className="h-3 w-3 text-indigo-400" />
                                  {isFinished ? "ফলাফল পরিবর্তন করুন" : "স্কোর দিন"}
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* MODAL 1 — Create Fixtures                                       */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="relative w-full max-w-lg rounded-3xl border border-amber-600/30 bg-[#0c0a00] p-6 sm:p-7 shadow-2xl space-y-5 my-8"
            style={{ boxShadow: "0 0 60px rgba(180,130,30,0.12), 0 25px 50px rgba(0,0,0,0.7)" }}
          >
            {/* Gold top accent */}
            <div className="absolute top-0 left-0 right-0 h-px rounded-t-3xl bg-gradient-to-r from-transparent via-amber-500/60 to-transparent" />

            <button
              onClick={() => setShowCreateModal(false)}
              className="absolute right-5 top-5 text-amber-500/60 hover:text-amber-300 transition"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-3 border-b border-amber-900/40 pb-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-yellow-600 shadow shadow-amber-500/30">
                <Sparkles className="h-5 w-5 text-slate-950" />
              </div>
              <div>
                <h2 className="text-lg font-black text-white">নতুন ফিক্সচার তৈরি করুন</h2>
                <p className="text-xs text-amber-200/50">টুর্নামেন্টের জন্য ম্যাচ শিডিউল সেট করুন</p>
              </div>
            </div>

            {/* Mode tabs */}
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-black/30 p-1 border border-amber-900/40">
              {(["table", "custom", "single"] as const).map((mode) => {
                const labels: Record<string, string> = { table: "টেবিল থেকে", custom: "কাস্টম দল", single: "একক ম্যাচ" };
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setCreateMode(mode)}
                    className={`rounded-lg py-2 text-xs font-bold transition cursor-pointer ${
                      createMode === mode
                        ? "bg-gradient-to-r from-amber-500 to-yellow-400 text-slate-950 shadow"
                        : "text-amber-200/60 hover:text-amber-100"
                    }`}
                  >
                    {labels[mode]}
                  </button>
                );
              })}
            </div>

            {/* Mode 1: Auto from standings */}
            {createMode === "table" && (
              <div className="space-y-4">
                <div className="rounded-2xl border border-amber-900/40 bg-black/20 p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-amber-300">
                    <span>বর্তমান পয়েন্ট টেবিলের দলসমূহ:</span>
                    <span className="rounded bg-amber-500/20 px-2 py-0.5 text-white">{standings.length}টি দল</span>
                  </div>
                  {standings.length === 0 ? (
                    <p className="text-xs text-amber-300/70 italic">
                      পয়েন্ট টেবিলে কোনো দল নেই। &quot;কাস্টম দল&quot; ট্যাব ব্যবহার করুন।
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pt-1">
                      {standings.map((s) => (
                        <span
                          key={s.team}
                          className="rounded-lg border border-amber-800/40 bg-amber-950/40 px-2.5 py-1 text-xs font-medium text-amber-100"
                        >
                          {s.team}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <FormatSelector value={includeSecondLeg} onChange={setIncludeSecondLeg} />

                <button
                  type="button"
                  disabled={submitting || standings.length < 2}
                  onClick={handleGenerateFromTable}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-400 hover:from-amber-400 hover:to-yellow-300 py-3 text-sm font-black text-slate-950 transition disabled:opacity-40 cursor-pointer shadow-lg shadow-amber-500/20"
                >
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  ফিক্সচার তৈরি করুন
                </button>
              </div>
            )}

            {/* Mode 2: Custom teams */}
            {createMode === "custom" && (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-amber-200">
                    দলগুলোর নাম লিখুন (কমা বা নতুন লাইন দিয়ে আলাদা করুন):
                  </label>
                  <textarea
                    rows={4}
                    value={customTeamsText}
                    onChange={(e) => setCustomTeamsText(e.target.value)}
                    placeholder="Real Madrid, Barcelona, Bayern Munich..."
                    className="w-full rounded-xl border border-amber-800/40 bg-black/30 p-3 text-xs text-white placeholder-amber-600/40 outline-none focus:border-amber-400 transition"
                  />
                  <p className="text-[11px] text-amber-300/50">কমপক্ষে ২টি দলের নাম দিতে হবে।</p>
                </div>
                <FormatSelector value={includeSecondLeg} onChange={setIncludeSecondLeg} compact />
                <button
                  type="button"
                  disabled={submitting || !customTeamsText.trim()}
                  onClick={handleGenerateFromCustom}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-400 hover:from-amber-400 hover:to-yellow-300 py-3 text-sm font-black text-slate-950 transition disabled:opacity-40 cursor-pointer shadow-lg shadow-amber-500/20"
                >
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  কাস্টম ফিক্সচার তৈরি করুন
                </button>
              </div>
            )}

            {/* Mode 3: Single match */}
            {createMode === "single" && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-amber-200">Home Team:</label>
                    <input
                      type="text"
                      value={singleHome}
                      onChange={(e) => setSingleHome(e.target.value)}
                      placeholder="Home Team..."
                      className="w-full rounded-xl border border-amber-800/40 bg-black/30 px-3 py-2 text-xs text-white placeholder-amber-600/40 outline-none focus:border-amber-400 transition"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-amber-200">Away Team:</label>
                    <input
                      type="text"
                      value={singleAway}
                      onChange={(e) => setSingleAway(e.target.value)}
                      placeholder="Away Team..."
                      className="w-full rounded-xl border border-amber-800/40 bg-black/30 px-3 py-2 text-xs text-white placeholder-amber-600/40 outline-none focus:border-amber-400 transition"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-amber-200">ম্যাচডে:</label>
                    <input
                      type="number"
                      min={1}
                      value={singleMatchday}
                      onChange={(e) => setSingleMatchday(Number(e.target.value) || 1)}
                      className="w-full rounded-xl border border-amber-800/40 bg-black/30 px-3 py-2 text-xs text-white outline-none focus:border-amber-400 transition"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-amber-200">লেগ:</label>
                    <select
                      value={singleLeg}
                      onChange={(e) => setSingleLeg(Number(e.target.value) as 1 | 2)}
                      className="w-full rounded-xl border border-amber-800/40 bg-black/30 px-3 py-2 text-xs text-white outline-none focus:border-amber-400 transition cursor-pointer"
                    >
                      <option value={1}>1st Leg</option>
                      <option value={2}>2nd Leg</option>
                    </select>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={submitting || !singleHome.trim() || !singleAway.trim()}
                  onClick={handleAddSingleMatch}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-400 hover:from-amber-400 hover:to-yellow-300 py-3 text-sm font-black text-slate-950 transition disabled:opacity-40 cursor-pointer shadow-lg shadow-amber-500/20"
                >
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  ম্যাচটি যোগ করুন
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* MODAL 2 — Record Match Result                                   */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      {resultTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4">
          <div
            className="relative w-full max-w-md rounded-3xl border border-amber-600/30 bg-[#0c0a00] p-6 shadow-2xl space-y-5"
            style={{ boxShadow: "0 0 60px rgba(180,130,30,0.12), 0 25px 50px rgba(0,0,0,0.7)" }}
          >
            <div className="absolute top-0 left-0 right-0 h-px rounded-t-3xl bg-gradient-to-r from-transparent via-amber-500/60 to-transparent" />

            <button
              onClick={() => setResultTarget(null)}
              className="absolute right-5 top-5 text-amber-500/60 hover:text-amber-300 transition"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="text-center space-y-1">
              <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-[10px] font-extrabold text-amber-300 tracking-widest uppercase">
                Matchday {resultTarget.matchday} · {resultTarget.leg === 2 ? "2nd Leg" : "1st Leg"}
              </span>
              <h2 className="text-xl font-black text-white mt-2">ম্যাচের স্কোর দিন</h2>
            </div>

            {/* Score entry */}
            <div
              className="rounded-2xl border border-amber-800/30 p-5"
              style={{ background: "linear-gradient(135deg,rgba(15,12,2,0.9),rgba(10,18,10,0.9))" }}
            >
              <div className="flex items-center justify-between gap-4">
                {/* Home */}
                <div className="flex-1 text-center space-y-2.5">
                  <TeamLogo
                    team={resultTarget.homeTeam}
                    logoUrl={getTeamLogoUrl(teamLogos, resultTarget.homeTeam)}
                    size={48}
                  />
                  <p className="font-extrabold text-sm text-white truncate" title={resultTarget.homeTeam}>
                    {resultTarget.homeTeam}
                  </p>
                  <input
                    type="number"
                    min={0}
                    value={resultHomeScore}
                    onChange={(e) => setResultHomeScore(Math.max(0, Number(e.target.value) || 0))}
                    className="w-20 text-center rounded-xl border border-amber-700/50 bg-black/50 py-2.5 text-2xl font-black text-amber-300 outline-none focus:border-amber-400"
                  />
                </div>

                <div className="flex flex-col items-center gap-1">
                  <span
                    className="text-2xl font-black"
                    style={{ background: "linear-gradient(135deg,#f59e0b,#d97706)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}
                  >
                    —
                  </span>
                  <span className="text-[9px] font-extrabold tracking-widest text-white/30 uppercase">VS</span>
                </div>

                {/* Away */}
                <div className="flex-1 text-center space-y-2.5">
                  <TeamLogo
                    team={resultTarget.awayTeam}
                    logoUrl={getTeamLogoUrl(teamLogos, resultTarget.awayTeam)}
                    size={48}
                  />
                  <p className="font-extrabold text-sm text-white truncate" title={resultTarget.awayTeam}>
                    {resultTarget.awayTeam}
                  </p>
                  <input
                    type="number"
                    min={0}
                    value={resultAwayScore}
                    onChange={(e) => setResultAwayScore(Math.max(0, Number(e.target.value) || 0))}
                    className="w-20 text-center rounded-xl border border-amber-700/50 bg-black/50 py-2.5 text-2xl font-black text-amber-300 outline-none focus:border-amber-400"
                  />
                </div>
              </div>
            </div>

            {/* Auto-update table checkbox */}
            <label className="flex items-center gap-2.5 text-xs text-amber-200/80 cursor-pointer p-3 rounded-xl border border-amber-900/40 bg-amber-950/20">
              <input
                type="checkbox"
                checked={resultUpdateTable}
                onChange={(e) => setResultUpdateTable(e.target.checked)}
                className="h-4 w-4 rounded accent-amber-500 cursor-pointer"
              />
              <span>এই ফলাফলের পয়েন্ট ও গোল পয়েন্ট টেবিলে স্বয়ংক্রিয়ভাবে যোগ করুন</span>
            </label>

            <button
              type="button"
              disabled={submitting}
              onClick={handleSaveResult}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-400 hover:from-amber-400 hover:to-yellow-300 py-3.5 text-sm font-black text-slate-950 transition disabled:opacity-40 cursor-pointer shadow-lg shadow-amber-500/20"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              ফলাফল সেভ করুন
            </button>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* MODAL 3 — Admin Auth                                            */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <AdminAuthModal
        isOpen={showAuthModal}
        onClose={() => {
          setShowAuthModal(false);
          setAuthPendingAction(null);
        }}
        onSuccess={() => {
          setIsAdmin(true);
          if (authPendingAction === "create") setShowCreateModal(true);
          setAuthPendingAction(null);
        }}
      />
    </div>
  );
}

/* ── Small reusable: Format selector ────────────────────────────────── */
function FormatSelector({
  value,
  onChange,
  compact = false,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  compact?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-semibold text-amber-200">ফরম্যাট:</label>
      <div className={`grid gap-2 ${compact ? "grid-cols-2" : "grid-cols-2"}`}>
        {[
          { v: true, title: "1st & 2nd Leg", sub: "হোম ও অ্যাওয়ে — ২ বার" },
          { v: false, title: "Single Leg", sub: "প্রত্যেক দল ১ বার" },
        ].map(({ v, title, sub }) => (
          <button
            key={String(v)}
            type="button"
            onClick={() => onChange(v)}
            className={`rounded-xl border p-3 text-left transition cursor-pointer ${
              value === v
                ? "border-amber-500 bg-amber-500/12 text-white"
                : "border-amber-900/40 bg-black/20 text-amber-200/50 hover:text-amber-100"
            }`}
          >
            <p className="text-xs font-black">{title}</p>
            {!compact && <p className="text-[10px] text-current/60 mt-0.5">{sub}</p>}
          </button>
        ))}
      </div>
    </div>
  );
}
