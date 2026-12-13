"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  KeyRound,
  LogIn,
  LogOut,
  Wallet,
  Users,
  Gavel,
  ShoppingBag,
  ArrowRightLeft,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Eye,
  EyeOff,
  Search,
  Lock,
  Sparkles,
  RefreshCw,
  ArrowRight,
  Clock,
} from "lucide-react";
import type { BiddingAuctionItem, WalletTransaction } from "@/lib/types";
import type {
  SheetPosition,
  SheetSquadPlayer,
  SheetTeamSquad,
} from "@/lib/sheet-squads";
import type { ManagerWalletAccount } from "@/lib/transfer-engine";

const MIN_SQUAD_PLAYERS = 23;

const POS_BADGE: Record<SheetPosition, string> = {
  GK: "bg-amber-500/20 text-amber-300 border-amber-400/40",
  DEF: "bg-sky-500/20 text-sky-300 border-sky-400/40",
  MID: "bg-emerald-500/20 text-emerald-300 border-emerald-400/40",
  FWD: "bg-rose-500/20 text-rose-300 border-rose-400/40",
};

function calcSelfReleaseRefund(price: number): number {
  if (price <= 0) return 0;
  return Math.min(price, 20);
}

function ManagerAccountPortalContent() {
  const searchParams = useSearchParams();

  const [loading, setLoading] = useState(true);
  const [managerTeam, setManagerTeam] = useState<string | null>(null);
  const [wallets, setWallets] = useState<ManagerWalletAccount[]>([]);
  const [teams, setTeams] = useState<SheetTeamSquad[]>([]);
  const [auctions, setAuctions] = useState<BiddingAuctionItem[]>([]);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);

  // Login form state
  const [selectedTeam, setSelectedTeam] = useState<string>("");
  const [pin, setPin] = useState<string>("");
  const [showPin, setShowPin] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Change own PIN state
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [savingPin, setSavingPin] = useState(false);

  // Roster filter
  const [rosterSearch, setRosterSearch] = useState("");
  const [posFilter, setPosFilter] = useState<"ALL" | SheetPosition>("ALL");

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const loadAccountData = useCallback(async () => {
    try {
      const [mgrRes, bidRes] = await Promise.all([
        fetch("/api/manager-auth", { cache: "no-store" }),
        fetch("/api/bidding", { cache: "no-store" }),
      ]);

      if (mgrRes.ok) {
        const m = await mgrRes.json();
        setManagerTeam(m.managerTeam || null);
      }

      if (bidRes.ok) {
        const b = await bidRes.json();
        const srvWallets: ManagerWalletAccount[] = Array.isArray(b.wallets)
          ? b.wallets
          : [];
        setWallets(srvWallets);
        setTeams(Array.isArray(b.teams) ? b.teams : []);
        setAuctions(Array.isArray(b.auctions) ? b.auctions : []);
        setTransactions(Array.isArray(b.transactions) ? b.transactions : []);

        if (srvWallets.length > 0) {
          setSelectedTeam((prev) => prev || srvWallets[0].team);
        }
      }
    } catch {
      // Ignore transient error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAccountData();
  }, [loadAccountData]);

  // Pre-select team from URL (?team=MAHDI)
  useEffect(() => {
    const qTeam = searchParams.get("team");
    if (qTeam && wallets.length > 0) {
      const found = wallets.find(
        (w) => w.team.toLowerCase() === qTeam.toLowerCase()
      );
      if (found) setSelectedTeam(found.team);
    }
  }, [searchParams, wallets]);

  const myWallet = useMemo(
    () =>
      managerTeam
        ? wallets.find((w) => w.team === managerTeam) ?? null
        : null,
    [wallets, managerTeam]
  );

  const mySquad = useMemo(
    () =>
      managerTeam
        ? teams.find((t) => t.team === managerTeam) ?? null
        : null,
    [teams, managerTeam]
  );

  const myPlayersFiltered = useMemo(() => {
    const list: SheetSquadPlayer[] = mySquad?.players ?? [];
    const q = rosterSearch.trim().toLowerCase();
    return list.filter((p) => {
      if (posFilter !== "ALL" && p.position !== posFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.position.toLowerCase().includes(q)
      );
    });
  }, [mySquad, rosterSearch, posFilter]);

  const myTransactions = useMemo(() => {
    if (!managerTeam) return [];
    const k = managerTeam.toLowerCase();
    return transactions.filter(
      (tx) =>
        tx.toTeam?.toLowerCase() === k || tx.fromTeam?.toLowerCase() === k
    );
  }, [transactions, managerTeam]);

  const myRelevantAuctions = useMemo(() => {
    if (!managerTeam) return [];
    return auctions.filter(
      (a) => a.status === "active" || a.status === "awaiting_approval"
    );
  }, [auctions, managerTeam]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    const targetTeam = selectedTeam || wallets[0]?.team || "";
    if (!targetTeam || !pin.trim()) {
      setFeedback({ type: "error", text: "আপনার দল এবং PIN লিখুন।" });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/manager-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "login",
          team: targetTeam,
          pin: pin.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "লগইন ব্যর্থ হয়েছে।");
      setManagerTeam(data.managerTeam || targetTeam);
      setPin("");
      setFeedback({ type: "success", text: data.message });
      await loadAccountData();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Login failed",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogout() {
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/manager-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout" }),
      });
      const data = await res.json();
      setManagerTeam(null);
      setFeedback({
        type: "success",
        text: data.message || "সফলভাবে লগআউট হয়েছে।",
      });
    } catch {
      setManagerTeam(null);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleChangeOwnPin(e: React.FormEvent) {
    e.preventDefault();
    if (!currentPin.trim() || newPin.trim().length < 3) {
      setFeedback({
        type: "error",
        text: "বর্তমান PIN এবং কমপক্ষে ৩ অক্ষরের নতুন PIN দিন।",
      });
      return;
    }
    setSavingPin(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/manager-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "change_own_pin",
          currentPin: currentPin.trim(),
          newPin: newPin.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "PIN পরিবর্তন ব্যর্থ হয়েছে।");
      setCurrentPin("");
      setNewPin("");
      setFeedback({ type: "success", text: data.message });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "PIN update error",
      });
    } finally {
      setSavingPin(false);
    }
  }

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center rounded-3xl border border-slate-800 bg-[#0b1322]/90 p-16 text-center">
        <Loader2 className="h-8 w-8 animate-spin text-emerald-400 mb-3" />
        <p className="text-sm font-semibold text-slate-300">
          ম্যানেজার অ্যাকাউন্ট পোর্টাল লোড হচ্ছে...
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      {feedback && (
        <div
          className={`flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-xs sm:text-sm font-semibold ${
            feedback.type === "success"
              ? "border-emerald-500/40 bg-emerald-950/40 text-emerald-200"
              : "border-rose-500/40 bg-rose-950/40 text-rose-200"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {!managerTeam ? (
        <>
          {/* INDIVIDUAL ACCOUNT LOGIN HERO */}
          <section className="rounded-3xl border border-sky-500/35 bg-gradient-to-br from-[#0c1d30]/95 via-[#0b1322]/95 to-[#070c16]/95 p-6 sm:p-8 shadow-2xl space-y-6">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/40 bg-sky-500/15 px-3 py-1 text-[11px] font-bold text-sky-300">
                <KeyRound className="h-3.5 w-3.5" />
                <span>Blundersliga Individual Manager Accounts</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black text-white">
                আপনার নিজস্ব ক্লাব অ্যাকাউন্টে লগইন করুন
              </h1>
              <p className="text-xs sm:text-sm text-slate-300">
                প্রতিটি দলের জন্য আলাদা অ্যাকাউন্ট ও PIN তৈরি করা আছে। লগইন করলে আপনার{" "}
                <strong className="text-emerald-300">লাইভ ওয়ালেট ব্যালেন্স</strong>,{" "}
                <strong className="text-amber-300">ফুল স্কোয়াড</strong>,{" "}
                <strong className="text-sky-300">ট্রান্সফার হিস্ট্রি</strong> দেখতে পারবেন এবং লাইভ বিডিংয়ে অংশ নিতে পারবেন।
              </p>
            </div>

            <form
              onSubmit={handleLogin}
              className="rounded-2xl border border-slate-800 bg-[#070c16]/90 p-5 grid grid-cols-1 md:grid-cols-12 gap-3.5 items-end"
            >
              <div className="md:col-span-5">
                <label className="text-xs font-bold text-slate-300 block mb-1.5">
                  আপনার ক্লাব / দল সিলেক্ট করুন
                </label>
                <select
                  value={selectedTeam || wallets[0]?.team || ""}
                  onChange={(e) => setSelectedTeam(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-[#0c1526] px-3.5 py-3 text-sm font-bold text-white outline-none focus:border-emerald-400"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.team}>
                      {w.team} — Bal: {w.liveBalance}M ({w.playerCount}P)
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-4">
                <label className="text-xs font-bold text-slate-300 block mb-1.5">
                  অ্যাকাউন্ট PIN / পাসওয়ার্ড
                </label>
                <div className="relative">
                  <input
                    type={showPin ? "text" : "password"}
                    required
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    placeholder="আপনার দলের PIN লিখুন"
                    className="w-full rounded-xl border border-slate-700 bg-[#0c1526] pl-3.5 pr-10 py-3 text-sm font-bold text-white placeholder:text-slate-500 outline-none focus:border-emerald-400"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                    aria-label="Toggle PIN visibility"
                  >
                    {showPin ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="md:col-span-3">
                <button
                  type="submit"
                  disabled={submitting || wallets.length === 0}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 py-3 px-4 text-sm font-black text-slate-950 transition shadow-lg shadow-emerald-500/25 cursor-pointer disabled:opacity-50"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <LogIn className="h-4 w-4" />
                  )}
                  <span>লগইন করুন</span>
                </button>
              </div>
            </form>
          </section>

          {/* ALL 11 INDIVIDUAL ACCOUNTS DIRECTORY */}
          <section className="space-y-3">
            <h2 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
              <Users className="h-5 w-5 text-emerald-400" />
              <span>সব ক্লাবের অ্যাকাউন্ট তালিকা ({wallets.length} Teams)</span>
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {wallets.map((w) => {
                const isSelected = selectedTeam === w.team;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => {
                      setSelectedTeam(w.team);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className={`rounded-2xl border p-4 text-left transition cursor-pointer flex items-center justify-between gap-3 ${
                      isSelected
                        ? "border-emerald-400 bg-emerald-500/15"
                        : "border-slate-800 bg-[#0a1220]/90 hover:border-sky-400/50"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-black text-white truncate">
                        {w.team}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                        Squad: {w.playerCount} Players • Sheet: {w.sheetBalance}M
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-base font-mono font-black text-emerald-300 tabular-nums">
                        {w.liveBalance}M
                      </p>
                      <span className="text-[10px] font-bold text-sky-300">
                        Select →
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </>
      ) : (
        <>
          {/* AUTHENTICATED MANAGER PERSONAL DASHBOARD */}
          <section className="rounded-3xl border border-emerald-500/40 bg-gradient-to-br from-[#0b241d]/95 via-[#0b1322]/95 to-[#070c16]/95 p-5 sm:p-7 shadow-2xl space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 text-[11px] font-bold text-emerald-300">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>ভেরিফায়েড ম্যানেজার ড্যাশবোর্ড</span>
                </div>
                <h1 className="text-2xl sm:text-4xl font-black text-white">
                  {managerTeam}
                </h1>
                <p className="text-xs sm:text-sm text-slate-300">
                  আপনার নিজস্ব বিড অ্যাকাউন্ট — এখান থেকে লাইভ ব্যালেন্স, নিজের স্কোয়াড এবং ট্রান্সফার হিস্ট্রি ম্যানেজ করুন।
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={loadAccountData}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 hover:bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-200 transition cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-emerald-400" />
                  <span>রিফ্রেশ</span>
                </button>
                <Link
                  href="/bidding"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 px-4 py-2 text-xs font-black text-slate-950 transition shadow-lg shadow-amber-500/20"
                >
                  <Gavel className="h-3.5 w-3.5" />
                  <span>লাইভ বিডিংয়ে যান</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link
                  href="/bidding?view=bought"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-3.5 py-2 text-xs font-bold text-emerald-300 transition"
                >
                  <ShoppingBag className="h-3.5 w-3.5" />
                  <span>কেনা প্লেয়ার (Viewer)</span>
                </Link>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-950/40 hover:bg-rose-900/60 px-3.5 py-2 text-xs font-bold text-rose-200 transition cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>লগআউট</span>
                </button>
              </div>
            </div>

            {/* Personal KPI Cards */}
            {myWallet && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
                <div className="rounded-2xl border border-emerald-500/35 bg-emerald-950/30 p-4">
                  <p className="text-[11px] font-bold text-emerald-200/80 flex items-center gap-1">
                    <Wallet className="h-3.5 w-3.5" />
                    <span>লাইভ ওয়ালেট ব্যালেন্স</span>
                  </p>
                  <p className="text-2xl sm:text-3xl font-mono font-black text-emerald-300 mt-1 tabular-nums">
                    {myWallet.liveBalance}M
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5 tabular-nums">
                    Sheet: {myWallet.sheetBalance}M{" "}
                    {myWallet.delta !== 0
                      ? `(${myWallet.delta > 0 ? `+${myWallet.delta}` : myWallet.delta}M)`
                      : ""}
                  </p>
                </div>

                <div className="rounded-2xl border border-sky-500/35 bg-sky-950/25 p-4">
                  <p className="text-[11px] font-bold text-sky-200/80 flex items-center gap-1">
                    <Users className="h-3.5 w-3.5" />
                    <span>আমার স্কোয়াড সাইজ</span>
                  </p>
                  <p className="text-2xl sm:text-3xl font-mono font-black text-white mt-1 tabular-nums">
                    {myWallet.playerCount}
                    <span className="text-xs font-bold text-slate-400 ml-1">
                      Players
                    </span>
                  </p>
                  <p className="text-[10px] text-sky-300/90 mt-0.5">
                    {myWallet.playerCount <= MIN_SQUAD_PLAYERS
                      ? `মিনিমাম ${MIN_SQUAD_PLAYERS} জন (রিলিজ লিমিট)`
                      : `মিনিমাম ${MIN_SQUAD_PLAYERS} জন (+${myWallet.playerCount - MIN_SQUAD_PLAYERS} extra)`}
                  </p>
                </div>

                <div className="rounded-2xl border border-amber-500/35 bg-amber-950/25 p-4">
                  <p className="text-[11px] font-bold text-amber-200/80 flex items-center gap-1">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>মোট স্কোয়াড ভ্যালু</span>
                  </p>
                  <p className="text-2xl sm:text-3xl font-mono font-black text-amber-300 mt-1 tabular-nums">
                    {mySquad?.totalSpent ?? 0}M
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    Release Clause: 150%
                  </p>
                </div>

                <div className="rounded-2xl border border-indigo-500/35 bg-indigo-950/25 p-4">
                  <p className="text-[11px] font-bold text-indigo-200/80 flex items-center gap-1">
                    <ArrowRightLeft className="h-3.5 w-3.5" />
                    <span>আমার ট্রান্সফার</span>
                  </p>
                  <p className="text-2xl sm:text-3xl font-mono font-black text-indigo-200 mt-1 tabular-nums">
                    {myTransactions.length}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    Self-Release: 20M
                  </p>
                </div>
              </div>
            )}
          </section>

          {/* LIVE / PENDING AUCTIONS STATUS */}
          {myRelevantAuctions.length > 0 && (
            <section className="rounded-3xl border border-amber-500/35 bg-[#12121f]/90 p-5 shadow-xl space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-black text-amber-200 flex items-center gap-2">
                  <Clock className="h-4 w-4 text-amber-400" />
                  <span>চলমান / অ্যাপ্রুভাল অপেক্ষমাণ বিডিং ({myRelevantAuctions.length})</span>
                </h2>
                <Link
                  href="/bidding"
                  className="text-xs font-extrabold text-amber-300 hover:text-amber-200"
                >
                  বিড রুমে যান →
                </Link>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {myRelevantAuctions.map((a) => {
                  const iAmLeading =
                    a.highestBidder?.toLowerCase() ===
                    managerTeam.toLowerCase();
                  return (
                    <Link
                      key={a.id}
                      href="/bidding"
                      className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 transition ${
                        iAmLeading
                          ? "border-emerald-400/60 bg-emerald-950/25"
                          : "border-slate-800 bg-[#080d18] hover:border-amber-400/50"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[9px] font-black ${
                              a.status === "active"
                                ? "bg-rose-500/20 text-rose-300 border border-rose-400/40"
                                : "bg-amber-500/20 text-amber-300 border border-amber-400/40"
                            }`}
                          >
                            {a.status === "active"
                              ? "LIVE"
                              : "AWAITING ADMIN"}
                          </span>
                          {iAmLeading && (
                            <span className="rounded-full bg-emerald-500/20 text-emerald-300 px-2 py-0.5 text-[9px] font-black">
                              👑 আপনি শীর্ষে
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-black text-white mt-1 truncate">
                          {a.playerName} ({a.position})
                        </p>
                        <p className="text-[11px] text-slate-400">
                          Leading: {a.highestBidder || "No bids yet"}
                        </p>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <p className="text-base font-mono font-black text-emerald-300">
                          {a.currentBid}M
                        </p>
                        <p className="text-[10px] text-amber-300">
                          RC 150%: {a.releaseClause}M
                        </p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          )}

          {/* MY SQUAD ROSTER */}
          <section className="rounded-3xl border border-slate-800 bg-[#0b1322]/90 p-5 sm:p-6 shadow-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-black text-white flex items-center gap-2">
                  <Users className="h-5 w-5 text-emerald-400" />
                  <span>
                    আমার ক্লাব স্কোয়াড ({mySquad?.players.length ?? 0} Players)
                  </span>
                </h2>
                <p className="text-xs text-slate-400">
                  সব ট্রান্সফার ও ভ্যালু বুস্ট অটোমেটিক সিঙ্ক করা আছে।
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={rosterSearch}
                    onChange={(e) => setRosterSearch(e.target.value)}
                    placeholder="প্লেয়ার খুঁজুন..."
                    className="w-40 sm:w-48 rounded-xl border border-slate-700 bg-[#070c16] pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-slate-500 outline-none focus:border-emerald-400"
                  />
                </div>
                <div className="flex items-center gap-1 bg-[#070c16] p-1 rounded-xl border border-slate-800">
                  {(["ALL", "GK", "DEF", "MID", "FWD"] as const).map((pos) => (
                    <button
                      key={pos}
                      type="button"
                      onClick={() => setPosFilter(pos)}
                      className={`rounded-lg px-2 py-1 text-[10px] font-black transition cursor-pointer ${
                        posFilter === pos
                          ? "bg-emerald-500 text-slate-950"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      {pos}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-[#070c16]">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 bg-[#060a12] text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                    <th className="py-3 px-4">#</th>
                    <th className="py-3 px-3">Pos</th>
                    <th className="py-3 px-3">Player Name</th>
                    <th className="py-3 px-3 text-right">Value</th>
                    <th className="py-3 px-3 text-right text-amber-300">
                      RC (150%)
                    </th>
                    <th className="py-3 px-4 text-right text-sky-300">
                      Self-Release
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-xs sm:text-sm">
                  {myPlayersFiltered.map((p, i) => (
                    <tr key={p.id} className="hover:bg-slate-900/50">
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-500 tabular-nums">
                        {i + 1}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`rounded border px-2 py-0.5 text-[10px] font-black ${POS_BADGE[p.position]}`}
                        >
                          {p.position}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-bold text-white">
                        {p.name}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-black text-emerald-300 tabular-nums">
                        {p.price}M
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-amber-300 tabular-nums">
                        {p.releaseClause}M
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold text-sky-300 tabular-nums">
                        +{calcSelfReleaseRefund(p.price)}M
                      </td>
                    </tr>
                  ))}
                  {myPlayersFiltered.length === 0 && (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-8 text-center text-xs text-slate-400"
                      >
                        কোনো প্লেয়ার পাওয়া যায়নি।
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* MY PERSONAL TRANSACTIONS + CHANGE OWN PIN */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Personal Transfer Ledger */}
            <section className="lg:col-span-7 rounded-3xl border border-slate-800 bg-[#0b1322]/90 p-5 shadow-xl space-y-3">
              <h2 className="text-base font-black text-white flex items-center gap-2">
                <ArrowRightLeft className="h-4 w-4 text-emerald-400" />
                <span>আমার ওয়ালেট ও ট্রান্সফার হিস্ট্রি ({myTransactions.length})</span>
              </h2>
              {myTransactions.length === 0 ? (
                <p className="text-xs text-slate-400 py-6 text-center rounded-2xl border border-slate-800 bg-[#070c16]">
                  এখনো আপনার অ্যাকাউন্টে কোনো ট্রান্সফার রেকর্ড নেই।
                </p>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {myTransactions.map((tx) => {
                    const isBuyer =
                      tx.toTeam?.toLowerCase() === managerTeam.toLowerCase();
                    return (
                      <div
                        key={tx.id}
                        className="rounded-xl border border-slate-800 bg-[#070c16] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-white truncate">
                            {tx.playerName}{" "}
                            <span className="text-[10px] text-slate-400">
                              ({tx.type.replace("_", " ").toUpperCase()})
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {tx.note ||
                              (tx.fromTeam && tx.toTeam
                                ? `${tx.fromTeam} → ${tx.toTeam}`
                                : tx.toTeam || tx.fromTeam)}
                          </p>
                        </div>
                        <span
                          className={`font-mono font-black shrink-0 tabular-nums ${
                            tx.type === "wallet_credit" ||
                            tx.type === "self_release" ||
                            (!isBuyer &&
                              (tx.type === "auction_sold" ||
                                tx.type === "release_clause"))
                              ? "text-emerald-300"
                              : "text-rose-300"
                          }`}
                        >
                          {tx.type === "wallet_credit" ||
                          tx.type === "self_release" ||
                          (!isBuyer &&
                            (tx.type === "auction_sold" ||
                              tx.type === "release_clause"))
                            ? `+${tx.amount}M`
                            : `-${tx.amount}M`}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Account Security: Change Own PIN */}
            <section className="lg:col-span-5 rounded-3xl border border-sky-500/30 bg-[#0b1322]/90 p-5 shadow-xl space-y-3">
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-sky-400" />
                <h2 className="text-base font-black text-white">
                  নিজের অ্যাকাউন্ট PIN পরিবর্তন করুন
                </h2>
              </div>
              <p className="text-xs text-slate-400">
                আপনার অ্যাকাউন্ট নিরাপদ রাখতে নিজের পছন্দের PIN সেট করে নিন।
              </p>
              <form onSubmit={handleChangeOwnPin} className="space-y-3 pt-1">
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">
                    বর্তমান PIN
                  </label>
                  <input
                    type="password"
                    required
                    value={currentPin}
                    onChange={(e) => setCurrentPin(e.target.value)}
                    placeholder="বর্তমান PIN লিখুন"
                    className="w-full rounded-xl border border-slate-700 bg-[#070c16] px-3 py-2.5 text-xs font-bold text-white outline-none focus:border-sky-400"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">
                    নতুন PIN (কমপক্ষে ৩ অক্ষর)
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value)}
                    placeholder="নতুন PIN লিখুন"
                    className="w-full rounded-xl border border-slate-700 bg-[#070c16] px-3 py-2.5 text-xs font-bold text-white outline-none focus:border-sky-400"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingPin}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 py-2.5 text-xs font-black text-slate-950 transition cursor-pointer disabled:opacity-50"
                >
                  {savingPin ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <KeyRound className="h-3.5 w-3.5" />
                  )}
                  <span>নতুন PIN সেভ করুন</span>
                </button>
              </form>
            </section>
          </div>
        </>
      )}
    </div>
  );
}

export default function AccountPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center p-16 text-slate-300 text-sm">
          <Loader2 className="h-5 w-5 animate-spin mr-2 text-emerald-400" />
          Loading Account Portal...
        </div>
      }
    >
      <ManagerAccountPortalContent />
    </Suspense>
  );
}
