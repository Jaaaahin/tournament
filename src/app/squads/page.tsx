"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Users,
  RefreshCw,
  ExternalLink,
  Search,
  Gavel,
  Wallet,
  Coins,
  ShieldCheck,
  Loader2,
  AlertCircle,
  LayoutGrid,
  List,
} from "lucide-react";
import type {
  SheetPosition,
  SheetSquadPlayer,
  SheetSquadsPayload,
  SheetTeamSquad,
} from "@/lib/sheet-squads";

const POSITION_STYLES: Record<
  SheetPosition,
  { badge: string; label: string; headerBg: string }
> = {
  GK: {
    badge: "bg-amber-500/20 text-amber-300 border-amber-400/40",
    label: "Goalkeepers (GK)",
    headerBg: "from-amber-500/15 to-transparent border-amber-500/30",
  },
  DEF: {
    badge: "bg-sky-500/20 text-sky-300 border-sky-400/40",
    label: "Defenders (DEF)",
    headerBg: "from-sky-500/15 to-transparent border-sky-500/30",
  },
  MID: {
    badge: "bg-emerald-500/20 text-emerald-300 border-emerald-400/40",
    label: "Midfielders (MID)",
    headerBg: "from-emerald-500/15 to-transparent border-emerald-500/30",
  },
  FWD: {
    badge: "bg-rose-500/20 text-rose-300 border-rose-400/40",
    label: "Forwards (FWD)",
    headerBg: "from-rose-500/15 to-transparent border-rose-500/30",
  },
};

const POS_ORDER: SheetPosition[] = ["GK", "DEF", "MID", "FWD"];

export default function SquadsPage() {
  const [data, setData] = useState<SheetSquadsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedTeamId, setSelectedTeamId] = useState<string>("all");
  const [posFilter, setPosFilter] = useState<SheetPosition | "ALL">("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<"team" | "all-players">("team");
  const [isAdmin, setIsAdmin] = useState(false);

  async function loadSheetSquads(forceRefresh = false) {
    if (forceRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/sheet-squads${forceRefresh ? "?refresh=1" : ""}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "স্কোয়াড ডেটাশিট লোড করা যায়নি।");
      setData(json as SheetSquadsPayload);
      if (
        selectedTeamId === "all" &&
        Array.isArray(json.teams) &&
        json.teams.length > 0
      ) {
        setSelectedTeamId(json.teams[0].id);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "স্কোয়াড ডেটাশিট লোড করতে সমস্যা হয়েছে।"
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    fetch("/api/auth", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setIsAdmin(Boolean(d.isAdmin)))
      .catch(() => setIsAdmin(false));
    loadSheetSquads(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const teams = useMemo(() => data?.teams ?? [], [data]);
  const allPlayers = useMemo(() => data?.allPlayers ?? [], [data]);

  const selectedTeam: SheetTeamSquad | null = useMemo(() => {
    if (!teams.length) return null;
    return teams.find((t) => t.id === selectedTeamId) ?? teams[0];
  }, [teams, selectedTeamId]);

  const filteredGlobalPlayers: SheetSquadPlayer[] = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allPlayers.filter((p) => {
      if (posFilter !== "ALL" && p.position !== posFilter) return false;
      if (q) {
        return (
          p.name.toLowerCase().includes(q) ||
          p.team.toLowerCase().includes(q) ||
          p.position.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [allPlayers, posFilter, searchQuery]);

  const filteredTeamPlayers: SheetSquadPlayer[] = useMemo(() => {
    if (!selectedTeam) return [];
    const q = searchQuery.trim().toLowerCase();
    return selectedTeam.players.filter((p) => {
      if (posFilter !== "ALL" && p.position !== posFilter) return false;
      if (q && !p.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [selectedTeam, posFilter, searchQuery]);

  // If user types a global search query while in team mode and current team has 0 hits, show global matches banner
  const globalMatchCount = searchQuery.trim()
    ? filteredGlobalPlayers.length
    : 0;

  return (
    <div className="space-y-6 pb-10">
      {/* Hero Header */}
      <section className="relative overflow-hidden rounded-3xl border border-emerald-500/30 bg-gradient-to-br from-[#0c1f19]/95 via-[#0a1420]/95 to-[#070d16]/95 p-5 sm:p-7 shadow-2xl backdrop-blur-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 text-[11px] font-bold text-emerald-300">
              <Users className="h-3.5 w-3.5" />
              <span>Blundersliga Live Squads Datasheet</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
              Official Team Squads &amp; Budgets
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              Google Sheet থেকে সরাসরি লাইভ সিঙ্ক করা সব দলের স্কোয়াড।{" "}
              <strong className="text-amber-300">Release Clause (150%)</strong> ট্রিগার করলে পুরো টাকা আগের মালিকের অ্যাকাউন্টে জমা হবে, আর{" "}
              <strong className="text-sky-300">নিজে রিলিজ করলে Base 20M</strong> রিফান্ড হয়ে বাকিটা লস হবে।
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => loadSheetSquads(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-3.5 py-2 text-xs font-bold text-emerald-200 transition cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
              />
              <span>{refreshing ? "সিঙ্ক হচ্ছে..." : "Sheet রিফ্রেশ"}</span>
            </button>

            {data?.sheetUrl && (
              <a
                href={data.sheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 hover:bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-200 transition"
              >
                <ExternalLink className="h-3.5 w-3.5 text-sky-400" />
                <span>Google Sheet</span>
              </a>
            )}

            <Link
              href="/bidding"
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 px-4 py-2 text-xs font-extrabold text-slate-950 transition shadow-lg shadow-amber-500/25"
            >
              <Gavel className="h-3.5 w-3.5" />
              <span>Bidding Tab →</span>
            </Link>
          </div>
        </div>

        {/* Summary KPI Strip */}
        {data && (
          <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-slate-800/80 bg-[#0d1524]/80 p-3">
              <p className="text-[11px] font-semibold text-slate-400">মোট দল</p>
              <p className="text-xl font-black text-white mt-0.5">{teams.length}</p>
            </div>
            <div className="rounded-2xl border border-slate-800/80 bg-[#0d1524]/80 p-3">
              <p className="text-[11px] font-semibold text-slate-400">মোট প্লেয়ার</p>
              <p className="text-xl font-black text-emerald-400 mt-0.5">
                {allPlayers.length}
              </p>
            </div>
            <div className="rounded-2xl border border-amber-500/25 bg-amber-950/20 p-3">
              <p className="text-[11px] font-semibold text-amber-300/80">
                Release Clause (Buyout)
              </p>
              <p className="text-xs sm:text-sm font-extrabold text-amber-300 mt-1">
                150% → আগের মালিক পাবে
              </p>
            </div>
            <div className="rounded-2xl border border-sky-500/25 bg-sky-950/20 p-3">
              <p className="text-[11px] font-semibold text-sky-300/80">
                নিজে রিলিজ (Self-Release)
              </p>
              <p className="text-xs sm:text-sm font-extrabold text-sky-300 mt-1">
                Base 20M রিফান্ড (বাকিটা লস)
              </p>
            </div>
          </div>
        )}
      </section>

      {error && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-rose-500/40 bg-rose-950/40 p-4 text-sm text-rose-200">
          <AlertCircle className="h-5 w-5 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-slate-800 bg-[#0c1322]/80 p-16 text-center">
          <Loader2 className="h-8 w-8 animate-spin text-emerald-400 mb-3" />
          <p className="text-sm font-semibold text-slate-200">
            Google Sheet থেকে সব দলের স্কোয়াড লোড হচ্ছে...
          </p>
        </div>
      ) : (
        <>
          {/* Controls Bar: View Toggle, Search, Position Filter */}
          <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between rounded-2xl border border-slate-800/90 bg-[#0c1322]/90 p-3.5 backdrop-blur-md">
            <div className="flex items-center gap-1.5 bg-[#070c16] p-1 rounded-xl border border-slate-800 self-start">
              <button
                type="button"
                onClick={() => setViewMode("team")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  viewMode === "team"
                    ? "bg-emerald-500 text-slate-950 shadow"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>Team Squads</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("all-players")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  viewMode === "all-players"
                    ? "bg-emerald-500 text-slate-950 shadow"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <List className="h-3.5 w-3.5" />
                <span>All Players ({allPlayers.length})</span>
              </button>
            </div>

            <div className="flex flex-1 flex-col sm:flex-row gap-2.5 sm:items-center justify-end">
              {/* Search */}
              <div className="relative flex-1 max-w-xs">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="প্লেয়ার বা দল খুঁজুন (e.g. Messi)..."
                  className="w-full rounded-xl border border-slate-700/80 bg-[#080e1a] pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-500 outline-none focus:border-emerald-400"
                />
              </div>

              {/* Position Filter */}
              <div className="flex items-center gap-1 flex-wrap">
                {(["ALL", "GK", "DEF", "MID", "FWD"] as const).map((pos) => (
                  <button
                    key={pos}
                    type="button"
                    onClick={() => setPosFilter(pos)}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] font-extrabold transition cursor-pointer border ${
                      posFilter === pos
                        ? "bg-indigo-500 text-white border-indigo-400"
                        : "bg-slate-900/70 text-slate-300 border-slate-700/80 hover:text-white"
                    }`}
                  >
                    {pos}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {viewMode === "team" && selectedTeam ? (
            <div className="space-y-5">
              {/* Sleek Horizontal Snap-Scrolling Club Carousel (Zero vertical clutter on mobile) */}
              <div className="relative">
                <div className="flex gap-2 overflow-x-auto snap-x snap-mandatory no-scrollbar pb-1.5 -mx-1 px-1">
                  {teams.map((t) => {
                    const active = t.id === selectedTeam.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setSelectedTeamId(t.id)}
                        className={`snap-start shrink-0 rounded-2xl px-3.5 py-2.5 text-left transition-all cursor-pointer border min-w-[138px] ${
                          active
                            ? "bg-gradient-to-br from-emerald-500 to-teal-500 text-slate-950 border-emerald-300 shadow-lg shadow-emerald-500/25 scale-[1.01]"
                            : "bg-[#0c1424]/90 text-slate-200 border-slate-800 hover:border-emerald-500/40 hover:bg-[#111c32]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-black truncate max-w-[105px]">
                            {t.team}
                          </span>
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[10px] font-black tabular-nums ${
                              active
                                ? "bg-slate-950/20 text-slate-950"
                                : "bg-slate-800 text-slate-300"
                            }`}
                          >
                            {t.playerCount}
                          </span>
                        </div>
                        <div
                          className={`mt-1 flex items-center justify-between text-[10px] font-bold tabular-nums ${
                            active ? "text-slate-900/80" : "text-slate-400"
                          }`}
                        >
                          <span>Spent: {t.totalSpent}M</span>
                          <span
                            className={
                              active
                                ? "text-slate-950 font-black"
                                : t.balance > 0
                                ? "text-emerald-400"
                                : "text-rose-400"
                            }
                          >
                            Bal: {t.balance}M
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Global Search Hint if user searched someone on another team */}
              {searchQuery.trim() &&
                filteredTeamPlayers.length === 0 &&
                globalMatchCount > 0 && (
                  <div className="flex items-center justify-between rounded-2xl border border-indigo-500/40 bg-indigo-950/30 px-4 py-3 text-xs text-indigo-200">
                    <span>
                      &ldquo;{searchQuery}&rdquo; এই দলে পাওয়া যায়নি, তবে অন্য দলে{" "}
                      <strong>{globalMatchCount}</strong> জন প্লেয়ার আছে।
                    </span>
                    <button
                      type="button"
                      onClick={() => setViewMode("all-players")}
                      className="rounded-lg bg-indigo-500 px-3 py-1.5 font-bold text-white hover:bg-indigo-400 cursor-pointer"
                    >
                      সব দলে দেখুন
                    </button>
                  </div>
                )}

              {/* Selected Team Header & Budget Stats */}
              <div className="rounded-3xl border border-emerald-500/25 bg-[#0b1322]/90 p-5 sm:p-6 shadow-xl backdrop-blur-xl">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-400">
                      Team Roster
                    </p>
                    <h2 className="text-2xl sm:text-3xl font-black text-white">
                      {selectedTeam.team}
                    </h2>
                  </div>

                  <div className="flex flex-wrap gap-2.5">
                    <div className="flex items-center gap-2 rounded-2xl border border-rose-500/30 bg-rose-950/30 px-4 py-2">
                      <Coins className="h-4 w-4 text-rose-400" />
                      <div>
                        <p className="text-[10px] font-semibold text-rose-200/70">
                          Total Spent
                        </p>
                        <p className="text-sm font-black text-rose-300">
                          {selectedTeam.totalSpent}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-950/30 px-4 py-2">
                      <Wallet className="h-4 w-4 text-emerald-400" />
                      <div>
                        <p className="text-[10px] font-semibold text-emerald-200/70">
                          Balance
                        </p>
                        <p className="text-sm font-black text-emerald-300">
                          {selectedTeam.balance}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 rounded-2xl border border-slate-700 bg-slate-900/70 px-4 py-2">
                      <ShieldCheck className="h-4 w-4 text-sky-400" />
                      <div>
                        <p className="text-[10px] font-semibold text-slate-400">
                          Squad Size
                        </p>
                        <p className="text-sm font-black text-white">
                          {selectedTeam.playerCount} Players
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Position Count Mini Pills */}
                <div className="mt-4 flex flex-wrap gap-2">
                  {POS_ORDER.map((pos) => (
                    <span
                      key={pos}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${POSITION_STYLES[pos].badge}`}
                    >
                      <span>{pos}</span>
                      <span className="opacity-80">
                        {selectedTeam.countsByPosition[pos]}
                      </span>
                    </span>
                  ))}
                </div>

                {/* Grouped Position Tables */}
                <div className="mt-5 grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {POS_ORDER.filter(
                    (pos) => posFilter === "ALL" || posFilter === pos
                  ).map((pos) => {
                    const posPlayers = filteredTeamPlayers.filter(
                      (p) => p.position === pos
                    );
                    if (posPlayers.length === 0) return null;

                    return (
                      <div
                        key={pos}
                        className="rounded-2xl border border-slate-800/90 bg-[#070d18]/90 overflow-hidden"
                      >
                        <div
                          className={`flex items-center justify-between px-4 py-2.5 bg-gradient-to-r border-b ${POSITION_STYLES[pos].headerBg}`}
                        >
                          <span className="text-xs font-extrabold text-white">
                            {POSITION_STYLES[pos].label}
                          </span>
                          <span className="text-[11px] font-bold text-slate-300">
                            {posPlayers.length} জন
                          </span>
                        </div>

                        <div className="divide-y divide-slate-800/70">
                          {posPlayers.map((p, idx) => (
                            <div
                              key={p.id}
                              className="flex items-center justify-between gap-2 px-4 py-2.5 hover:bg-slate-900/60 transition"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="text-[11px] font-mono text-slate-500 w-5 shrink-0">
                                  {idx + 1}.
                                </span>
                                <div className="min-w-0">
                                  <p className="text-sm font-bold text-white truncate flex items-center gap-1.5">
                                    <span>{p.name}</span>
                                    {p.isLoan && (
                                      <span className="rounded bg-purple-500/20 border border-purple-400/40 px-1.5 py-0.2 text-[9px] font-bold text-purple-300">
                                        LOAN
                                      </span>
                                    )}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <div className="text-right">
                                  <p className="text-xs font-extrabold text-emerald-300 tabular-nums">
                                    {p.price}M
                                  </p>
                                  <p className="text-[10px] font-semibold text-amber-300/90 tabular-nums">
                                    RC 150%: {p.releaseClause}M
                                  </p>
                                  <p className="text-[9px] font-medium text-sky-300/80 tabular-nums">
                                    Self-Rel: +{p.selfReleaseRefund}M (Loss {p.selfReleaseLoss}M)
                                  </p>
                                </div>
                                {isAdmin && (
                                  <Link
                                    href={`/bidding?player=${encodeURIComponent(p.name)}&pos=${p.position}&from=${encodeURIComponent(p.team)}&price=${p.price}`}
                                    className="rounded-lg border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500 hover:text-slate-950 px-2 py-1 text-[10px] font-extrabold text-amber-300 transition"
                                    title="Start Bidding for this player"
                                  >
                                    Bid
                                  </Link>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            /* All Players Searchable Master Datasheet */
            <div className="rounded-3xl border border-slate-800 bg-[#0b1322]/90 overflow-hidden shadow-xl">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 bg-[#080e1a] text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                      <th className="py-3 px-4">#</th>
                      <th className="py-3 px-3">Pos</th>
                      <th className="py-3 px-3">Player</th>
                      <th className="py-3 px-3">Team / Manager</th>
                      <th className="py-3 px-3 text-right">Bought Budget</th>
                      <th className="py-3 px-4 text-right text-amber-300">
                        Release Clause (150%)
                      </th>
                      <th className="py-3 px-4 text-right text-sky-300">
                        Self-Release (20M)
                      </th>
                      {isAdmin && <th className="py-3 px-4 text-right">Auction</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 text-xs sm:text-sm">
                    {filteredGlobalPlayers.map((p, idx) => (
                      <tr
                        key={p.id}
                        className="hover:bg-slate-900/60 transition"
                      >
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-extrabold ${POSITION_STYLES[p.position].badge}`}
                          >
                            {p.position}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-bold text-white">
                          {p.name}
                        </td>
                        <td className="py-2.5 px-3 text-slate-300 font-semibold">
                          {p.team}
                        </td>
                        <td className="py-2.5 px-3 text-right font-extrabold text-emerald-300 tabular-nums">
                          {p.price}M
                        </td>
                        <td className="py-2.5 px-4 text-right font-extrabold text-amber-300 tabular-nums">
                          {p.releaseClause}M
                        </td>
                        <td className="py-2.5 px-4 text-right font-bold text-sky-300 tabular-nums">
                          +{p.selfReleaseRefund}M{" "}
                          <span className="text-[10px] text-rose-400/80">
                            (-{p.selfReleaseLoss}M)
                          </span>
                        </td>
                        {isAdmin && (
                          <td className="py-2.5 px-4 text-right">
                            <Link
                              href={`/bidding?player=${encodeURIComponent(p.name)}&pos=${p.position}&from=${encodeURIComponent(p.team)}&price=${p.price}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500 hover:text-slate-950 px-2.5 py-1 text-[11px] font-extrabold text-amber-300 transition"
                            >
                              <Gavel className="h-3 w-3" />
                              <span>Start Bid</span>
                            </Link>
                          </td>
                        )}
                      </tr>
                    ))}
                    {filteredGlobalPlayers.length === 0 && (
                      <tr>
                        <td
                          colSpan={isAdmin ? 7 : 6}
                          className="py-10 text-center text-slate-400 text-sm"
                        >
                          কোনো প্লেয়ার পাওয়া যায়নি।
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
