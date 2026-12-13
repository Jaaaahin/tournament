"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Trophy,
  Gavel,
  Users,
  Table2,
  Calendar,
  TrendingUp,
  ShoppingBag,
  Sparkles,
  KeyRound,
  ArrowRight,
  Wallet,
  Shield,
  Flame,
  CheckCircle2,
  UserCircle2,
  Upload,
} from "lucide-react";
import type {
  BiddingAuctionItem,
  TeamStanding,
  WalletTransaction,
} from "@/lib/types";
import type { ManagerWalletAccount } from "@/lib/transfer-engine";
import { StandingsTable } from "@/components/StandingsTable";

const MIN_SQUAD_PLAYERS = 23;

export default function BlundersligaLandingPage() {
  const [isAdmin, setIsAdmin] = useState(false);
  const [managerTeam, setManagerTeam] = useState<string | null>(null);
  const [standings, setStandings] = useState<TeamStanding[]>([]);
  const [wallets, setWallets] = useState<ManagerWalletAccount[]>([]);
  const [auctions, setAuctions] = useState<BiddingAuctionItem[]>([]);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function loadLandingData() {
      try {
        const [authRes, mgrRes, tableRes, bidRes] = await Promise.all([
          fetch("/api/auth", { cache: "no-store" }),
          fetch("/api/manager-auth", { cache: "no-store" }),
          fetch("/api/table", { cache: "no-store" }),
          fetch("/api/bidding", { cache: "no-store" }),
        ]);

        if (!active) return;

        if (authRes.ok) {
          const a = await authRes.json();
          setIsAdmin(Boolean(a.isAdmin));
        }
        if (mgrRes.ok) {
          const m = await mgrRes.json();
          setManagerTeam(m.managerTeam || null);
        }
        if (tableRes.ok) {
          const t = await tableRes.json();
          setStandings(Array.isArray(t.standings) ? t.standings : []);
        }
        if (bidRes.ok) {
          const b = await bidRes.json();
          setWallets(Array.isArray(b.wallets) ? b.wallets : []);
          setAuctions(Array.isArray(b.auctions) ? b.auctions : []);
          setTransactions(Array.isArray(b.transactions) ? b.transactions : []);
        }
      } catch {
        // Keep graceful defaults
      } finally {
        if (active) setLoading(false);
      }
    }
    loadLandingData();
    return () => {
      active = false;
    };
  }, []);

  const liveAuctionsCount = useMemo(
    () => auctions.filter((a) => a.status === "active").length,
    [auctions]
  );
  const awaitingCount = useMemo(
    () => auctions.filter((a) => a.status === "awaiting_approval").length,
    [auctions]
  );
  const latestBought = useMemo(
    () =>
      transactions.filter(
        (tx) =>
          (tx.type === "auction_sold" || tx.type === "release_clause") &&
          Boolean(tx.toTeam)
      ),
    [transactions]
  );
  const totalPlayers = useMemo(
    () => wallets.reduce((sum, w) => sum + w.playerCount, 0),
    [wallets]
  );
  const tableLeader = standings[0] ?? null;

  const featureCards = [
    {
      href: "/account",
      title: "সবার আলাদা অ্যাকাউন্ট",
      subtitle: managerTeam
        ? `লগইনকৃত: ${managerTeam}`
        : "নিজের ক্লাব অ্যাকাউন্টে লগইন করুন",
      desc: "প্রতিটি ম্যানেজারের নিজস্ব ওয়ালেট, স্কোয়াড রোস্টার, ট্রান্সফার হিস্ট্রি ও PIN সিকিউরিটি।",
      icon: UserCircle2,
      accent: "from-sky-500/25 via-emerald-500/15 to-[#0b1322]",
      border: "border-sky-400/40 hover:border-sky-300",
      iconBg: "bg-sky-500/20 text-sky-300 border-sky-400/40",
    },
    {
      href: "/bidding",
      title: "লাইভ বিডিং রুম",
      subtitle:
        liveAuctionsCount > 0
          ? `${liveAuctionsCount}টি লাইভ অকশন চলছে`
          : "রিয়েল-টাইম অকশন ও ওয়ালেট",
      desc: "নিজের ভেরিফায়েড অ্যাকাউন্ট ব্যালেন্স অনুযায়ী লাইভ বিড করুন; 150% RC ও 20M রিলিজ রুলসহ।",
      icon: Gavel,
      accent: "from-amber-500/25 via-orange-500/10 to-[#0b1322]",
      border: "border-amber-400/40 hover:border-amber-300",
      iconBg: "bg-amber-500/20 text-amber-300 border-amber-400/40",
    },
    {
      href: "/bidding?view=bought",
      title: "সর্বশেষ কেনা প্লেয়ার",
      subtitle: `${latestBought.length}টি কনফার্মড ট্রান্সফার`,
      desc: "পাবলিক ভিউয়ার বোর্ড — কোন দল কাকে কত দামে কিনেছে ও নতুন 150% RC সবাই লাইভ দেখতে পারবে।",
      icon: ShoppingBag,
      accent: "from-emerald-500/25 via-teal-500/10 to-[#0b1322]",
      border: "border-emerald-400/40 hover:border-emerald-300",
      iconBg: "bg-emerald-500/20 text-emerald-300 border-emerald-400/40",
    },
    {
      href: "/squads",
      title: "লাইভ ক্লাব স্কোয়াডস",
      subtitle: `${wallets.length || 11}টি দল • ${totalPlayers || 265} প্লেয়ার`,
      desc: "গুগল শিট ও লাইভ ট্রান্সফার সিঙ্ক করা প্রতিটি দলের ফুল স্কোয়াড, দাম ও 150% RC।",
      icon: Users,
      accent: "from-teal-500/20 via-cyan-500/10 to-[#0b1322]",
      border: "border-teal-400/35 hover:border-teal-300",
      iconBg: "bg-teal-500/20 text-teal-300 border-teal-400/40",
    },
    {
      href: "/table",
      title: "অফিসিয়াল পয়েন্ট টেবিল",
      subtitle: tableLeader
        ? `শীর্ষে: ${tableLeader.team} (${tableLeader.Pts} pts)`
        : "লাইভ স্ট্যান্ডিংস ও ফর্ম",
      desc: "প্রতিটি ম্যাচের পর অটো-আপডেট হওয়া পয়েন্ট টেবিল, গোল ডিফারেন্স ও WhatsApp শেয়ার।",
      icon: Table2,
      accent: "from-indigo-500/20 via-blue-500/10 to-[#0b1322]",
      border: "border-indigo-400/35 hover:border-indigo-300",
      iconBg: "bg-indigo-500/20 text-indigo-300 border-indigo-400/40",
    },
    {
      href: "/fixtures",
      title: "ফিক্সচার ও রোডম্যাপ",
      subtitle: "ম্যাচ শিডিউল ও টুর্নামেন্ট ট্র্যাক",
      desc: "রাউন্ড-রবিন ফিক্সচার, ম্যাচ রেজাল্ট ও ফিফা রোডম্যাপ এক জায়গায়।",
      icon: Calendar,
      accent: "from-purple-500/20 via-fuchsia-500/10 to-[#0b1322]",
      border: "border-purple-400/35 hover:border-purple-300",
      iconBg: "bg-purple-500/20 text-purple-300 border-purple-400/40",
    },
  ];

  return (
    <div className="space-y-8 pb-12">
      {/* HERO SECTION */}
      <section className="relative overflow-hidden rounded-3xl border border-amber-500/40 bg-gradient-to-br from-[#0c261b]/95 via-[#091620]/95 to-[#060b14]/95 p-6 sm:p-9 shadow-[0_0_60px_-15px_rgba(16,185,129,0.3)]">
        <div
          className="absolute inset-0 bg-cover bg-[position:85%_20%] opacity-25 pointer-events-none"
          style={{ backgroundImage: "url('/blundersliga-founder.jpg')" }}
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#050d0a] via-[#061015]/85 to-[#050d0a]/50 pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row items-center justify-between gap-7">
          <div className="max-w-2xl space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/50 bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-300">
                <Sparkles className="h-3.5 w-3.5 text-amber-400 animate-pulse" />
                <span>Honour &bull; Vision &bull; Legacy</span>
              </span>
              {liveAuctionsCount > 0 && (
                <Link
                  href="/bidding"
                  className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/50 bg-rose-500/20 px-3 py-1 text-xs font-black text-rose-200 animate-pulse"
                >
                  <Flame className="h-3.5 w-3.5 text-rose-400" />
                  <span>{liveAuctionsCount} LIVE BIDDING</span>
                </Link>
              )}
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-black tracking-tight text-white drop-shadow-[0_2px_18px_rgba(0,0,0,0.85)]">
              Blunders
              <span className="bg-gradient-to-r from-emerald-400 via-teal-300 to-amber-300 bg-clip-text text-transparent">
                liga
              </span>
            </h1>

            <p className="text-sm sm:text-base leading-relaxed text-slate-200/90 max-w-xl">
              অফিসিয়াল ফুটবল টুর্নামেন্ট ট্র্যাকার, লাইভ পয়েন্ট টেবিল, স্কোয়াড মার্কেট এবং{" "}
              <strong className="text-emerald-300">প্রতিটি দলের নিজস্ব বিড অ্যাকাউন্ট পোর্টাল</strong>।
              নিজের ক্লাব অ্যাকাউন্টে লগইন করে ওয়ালেট ব্যালেন্স দেখুন এবং লাইভ বিডিংয়ে অংশ নিন।
            </p>

            {/* Primary CTAs */}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <Link
                href="/account"
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 px-5 py-3 text-sm font-black text-slate-950 transition shadow-lg shadow-emerald-500/30"
              >
                <KeyRound className="h-4 w-4" />
                <span>
                  {managerTeam
                    ? `আমার অ্যাকাউন্ট (${managerTeam})`
                    : "নিজের অ্যাকাউন্টে লগইন করুন"}
                </span>
                <ArrowRight className="h-4 w-4" />
              </Link>

              <Link
                href="/bidding"
                className="inline-flex items-center gap-2 rounded-xl border border-amber-400/60 bg-amber-500/20 hover:bg-amber-500/30 px-5 py-3 text-sm font-extrabold text-amber-200 transition"
              >
                <Gavel className="h-4 w-4" />
                <span>লাইভ বিডিং রুম</span>
              </Link>

              <Link
                href="/table"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/80 hover:bg-slate-800 px-4 py-3 text-sm font-bold text-slate-200 transition"
              >
                <Table2 className="h-4 w-4 text-emerald-400" />
                <span>পয়েন্ট টেবিল</span>
              </Link>

              {isAdmin && (
                <>
                  <Link
                    href="/admin"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/50 bg-emerald-950/60 hover:bg-emerald-900/60 px-4 py-3 text-xs font-black text-emerald-300 transition"
                  >
                    <Shield className="h-4 w-4" />
                    <span>Admin Panel</span>
                    {awaitingCount > 0 && (
                      <span className="rounded-full bg-amber-400 text-slate-950 px-1.5 py-0.5 text-[10px] font-black">
                        {awaitingCount}
                      </span>
                    )}
                  </Link>
                  <Link
                    href="/upload"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-950/50 hover:bg-sky-900/60 px-4 py-3 text-xs font-bold text-sky-300 transition"
                  >
                    <Upload className="h-4 w-4" />
                    <span>Upload Screenshot</span>
                  </Link>
                </>
              )}
            </div>
          </div>

          {/* Right: Founder Portrait Card */}
          <div className="relative flex-shrink-0 group w-full lg:w-auto flex justify-center">
            <div className="absolute -inset-1 rounded-2xl bg-gradient-to-r from-amber-500/40 to-emerald-500/40 opacity-70 blur-md group-hover:opacity-100 transition duration-500" />
            <div className="relative rounded-2xl overflow-hidden border-2 border-amber-400/60 shadow-[0_0_30px_rgba(245,158,11,0.3)] bg-black/80 max-w-sm w-full">
              <img
                src="/blundersliga-founder.jpg"
                alt="Founder of Blundersliga"
                className="w-full h-56 sm:h-64 object-cover object-[75%_20%] group-hover:scale-105 transition duration-500"
              />
              <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/95 via-black/65 to-transparent p-3.5 pt-8 text-center">
                <p className="text-xs font-extrabold tracking-widest text-amber-300 uppercase">
                  Founder of Blundersliga
                </p>
                <p className="text-[10px] text-amber-100/80 tracking-wider">
                  Honour &bull; Vision &bull; Legacy
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Live KPI Strip */}
        <div className="relative z-10 mt-6 grid grid-cols-2 lg:grid-cols-4 gap-3 pt-5 border-t border-white/10">
          <div className="rounded-2xl border border-slate-800/90 bg-[#070d18]/80 p-3.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              ক্লাব ও অ্যাকাউন্ট
            </p>
            <p className="text-xl sm:text-2xl font-black text-white mt-0.5 tabular-nums">
              {wallets.length || 11}{" "}
              <span className="text-xs font-bold text-emerald-400">
                Teams ({totalPlayers || 265}P)
              </span>
            </p>
          </div>
          <div className="rounded-2xl border border-slate-800/90 bg-[#070d18]/80 p-3.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              লাইভ বিডিং
            </p>
            <p className="text-xl sm:text-2xl font-black text-amber-300 mt-0.5 tabular-nums">
              {liveAuctionsCount}{" "}
              <span className="text-xs font-bold text-slate-400">
                Active {awaitingCount > 0 ? `• ${awaitingCount} Pending` : ""}
              </span>
            </p>
          </div>
          <div className="rounded-2xl border border-slate-800/90 bg-[#070d18]/80 p-3.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              কেনা প্লেয়ার (Viewer)
            </p>
            <p className="text-xl sm:text-2xl font-black text-emerald-300 mt-0.5 tabular-nums">
              {latestBought.length}{" "}
              <span className="text-xs font-bold text-slate-400">Transfers</span>
            </p>
          </div>
          <div className="rounded-2xl border border-slate-800/90 bg-[#070d18]/80 p-3.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              টেবিল লিডার (#1)
            </p>
            <p className="text-base sm:text-lg font-black text-white mt-1 truncate">
              {tableLeader
                ? `${tableLeader.team} (${tableLeader.Pts} pts)`
                : "Blundersliga Live"}
            </p>
          </div>
        </div>
      </section>

      {/* INDIVIDUAL MANAGER ACCOUNTS DIRECTORY */}
      <section className="rounded-3xl border border-sky-500/30 bg-[#0a1220]/90 p-5 sm:p-6 shadow-2xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/40 bg-sky-500/15 px-2.5 py-0.5 text-[10px] font-black text-sky-300">
              <KeyRound className="h-3 w-3" />
              <span>INDIVIDUAL MANAGER ACCOUNTS</span>
            </div>
            <h2 className="text-lg sm:text-xl font-black text-white">
              প্রতিটি দলের আলাদা অ্যাকাউন্ট — আপনার ক্লাব সিলেক্ট করে লগইন করুন
            </h2>
            <p className="text-xs text-slate-400">
              প্রতিটি ম্যানেজারের নিজস্ব ড্যাশবোর্ড, লাইভ ওয়ালেট ব্যালেন্স, স্কোয়াড লিস্ট এবং বিড করার ক্ষমতা রয়েছে।
            </p>
          </div>

          <Link
            href="/account"
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 px-4 py-2 text-xs font-black text-slate-950 transition shrink-0"
          >
            <UserCircle2 className="h-4 w-4" />
            <span>{managerTeam ? "আমার ড্যাশবোর্ড" : "অ্যাকাউন্ট পোর্টাল"}</span>
          </Link>
        </div>

        {loading && wallets.length === 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="h-28 rounded-2xl border border-slate-800 bg-slate-900/50 animate-pulse"
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {wallets.map((w) => {
              const isMine = managerTeam === w.team;
              const atMin = w.playerCount <= MIN_SQUAD_PLAYERS;
              return (
                <Link
                  key={w.id}
                  href={`/account?team=${encodeURIComponent(w.team)}`}
                  className={`group rounded-2xl border p-4 transition-all flex flex-col justify-between gap-3 ${
                    isMine
                      ? "border-emerald-400 bg-gradient-to-br from-emerald-500/20 via-teal-500/10 to-[#0a1322] shadow-[0_0_24px_-6px_rgba(16,185,129,0.45)]"
                      : "border-slate-800 bg-[#070d18]/90 hover:border-sky-400/50 hover:bg-[#0b1526]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-black text-white truncate group-hover:text-emerald-300 transition">
                        {w.team}
                      </p>
                      <p className="text-[10px] text-slate-400 mt-0.5 flex items-center gap-1">
                        {isMine ? (
                          <span className="inline-flex items-center gap-1 text-emerald-300 font-bold">
                            <CheckCircle2 className="h-3 w-3" />
                            লগইনকৃত অ্যাকাউন্ট
                          </span>
                        ) : (
                          <span>Manager Account</span>
                        )}
                      </p>
                    </div>
                    <span
                      className={`rounded-md px-1.5 py-0.5 text-[10px] font-black tabular-nums shrink-0 ${
                        atMin
                          ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                          : "bg-slate-800 text-slate-300"
                      }`}
                    >
                      {w.playerCount}P
                    </span>
                  </div>

                  <div className="flex items-end justify-between gap-2 pt-1 border-t border-slate-800/80">
                    <div>
                      <p className="text-[10px] text-slate-400 flex items-center gap-1">
                        <Wallet className="h-3 w-3 text-emerald-400" />
                        <span>Live Balance</span>
                      </p>
                      <p className="text-lg font-mono font-black text-emerald-300 tabular-nums">
                        {w.liveBalance}M
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900/90 group-hover:border-sky-400/60 group-hover:text-sky-300 px-2.5 py-1 text-[11px] font-bold text-slate-300 transition">
                      <span>{isMine ? "Open" : "Login"}</span>
                      <ArrowRight className="h-3 w-3" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* FEATURE NAVIGATION GRID */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg sm:text-xl font-black text-white flex items-center gap-2">
            <Trophy className="h-5 w-5 text-amber-400" />
            <span>টুর্নামেন্ট হাব — এক ক্লিকে সবকিছু</span>
          </h2>
          <Link
            href="/roadmap"
            className="text-xs font-bold text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-1"
          >
            <TrendingUp className="h-3.5 w-3.5" />
            <span>ফিফা রোডম্যাপ →</span>
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {featureCards.map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.href}
                href={card.href}
                className={`group rounded-3xl border bg-gradient-to-br p-5 transition-all shadow-xl flex flex-col justify-between gap-3 ${card.accent} ${card.border}`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className={`flex h-10 w-10 items-center justify-center rounded-xl border ${card.iconBg}`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <ArrowRight className="h-4 w-4 text-slate-500 group-hover:text-white group-hover:translate-x-1 transition" />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-white">
                      {card.title}
                    </h3>
                    <p className="text-[11px] font-bold text-emerald-300/90 mt-0.5">
                      {card.subtitle}
                    </p>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-300">
                    {card.desc}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* LATEST BOUGHT PLAYERS MINI-SHOWCASE (if any) */}
      {latestBought.length > 0 && (
        <section className="rounded-3xl border border-emerald-500/30 bg-[#091420]/90 p-5 shadow-xl space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
              <ShoppingBag className="h-5 w-5 text-emerald-400" />
              <span>সর্বশেষ কেনা প্লেয়ার ({latestBought.length})</span>
            </h2>
            <Link
              href="/bidding?view=bought"
              className="text-xs font-bold text-emerald-300 hover:text-emerald-200"
            >
              সব দেখুন →
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {latestBought.slice(0, 3).map((tx) => (
              <div
                key={tx.id}
                className="rounded-2xl border border-slate-800 bg-[#070c16] p-3.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-black text-white truncate">
                    {tx.playerName}{" "}
                    <span className="text-[10px] text-slate-400">
                      ({tx.position})
                    </span>
                  </p>
                  <p className="text-xs font-bold text-emerald-300 truncate">
                    → {tx.toTeam}
                  </p>
                  <p className="text-[10px] text-slate-400 truncate">
                    From: {tx.fromTeam || "Free Agent"}
                  </p>
                </div>
                <div className="text-right shrink-0 tabular-nums">
                  <p className="text-base font-mono font-black text-white">
                    {tx.amount}M
                  </p>
                  <p className="text-[10px] font-bold text-amber-300">
                    RC 150%: {tx.newReleaseClause ?? Math.round(tx.amount * 1.5)}M
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* LIVE STANDINGS PREVIEW */}
      {standings.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-black text-white flex items-center gap-2">
              <Table2 className="h-5 w-5 text-emerald-400" />
              <span>লাইভ পয়েন্ট টেবিল প্রিভিউ</span>
            </h2>
            <Link
              href="/table"
              className="text-xs font-bold text-emerald-400 hover:text-emerald-300"
            >
              ফুল টেবিল দেখুন →
            </Link>
          </div>
          <StandingsTable standings={standings.slice(0, 6)} compact />
        </section>
      )}
    </div>
  );
}
