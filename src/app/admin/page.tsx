"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Shield,
  CheckCircle2,
  XCircle,
  Gavel,
  Wallet,
  KeyRound,
  Copy,
  Check,
  RefreshCw,
  ArrowRightLeft,
  RotateCcw,
  Clock,
  AlertCircle,
  Loader2,
  Upload,
  Users,
  Plus,
  Minus,
} from "lucide-react";
import { AdminAuthModal } from "@/components/AdminAuthModal";
import type { BiddingAuctionItem, WalletTransaction } from "@/lib/types";
import type { ManagerWalletAccount } from "@/lib/transfer-engine";

interface ManagerAccountRow {
  team: string;
  pin: string;
}

const MIN_SQUAD_PLAYERS = 23;

export default function AdminDashboardPage() {
  const [isAdmin, setIsAdmin] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);

  const [loading, setLoading] = useState(true);
  const [auctions, setAuctions] = useState<BiddingAuctionItem[]>([]);
  const [wallets, setWallets] = useState<ManagerWalletAccount[]>([]);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [accounts, setAccounts] = useState<ManagerAccountRow[]>([]);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [pinDrafts, setPinDrafts] = useState<Record<string, string>>({});
  const [walletDrafts, setWalletDrafts] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const loadDashboard = useCallback(async () => {
    try {
      const authRes = await fetch("/api/auth", { cache: "no-store" });
      const authData = authRes.ok ? await authRes.json() : { isAdmin: false };
      const adminFlag = Boolean(authData.isAdmin);
      setIsAdmin(adminFlag);
      setAuthChecked(true);

      if (!adminFlag) {
        setLoading(false);
        return;
      }

      const [bidRes, accRes] = await Promise.all([
        fetch("/api/bidding", { cache: "no-store" }),
        fetch("/api/manager-auth", { cache: "no-store" }),
      ]);

      if (bidRes.ok) {
        const b = await bidRes.json();
        setAuctions(Array.isArray(b.auctions) ? b.auctions : []);
        setWallets(Array.isArray(b.wallets) ? b.wallets : []);
        setTransactions(Array.isArray(b.transactions) ? b.transactions : []);
      }

      if (accRes.ok) {
        const a = await accRes.json();
        if (Array.isArray(a.accounts)) {
          setAccounts(a.accounts);
          setPinDrafts((prev) => {
            const next = { ...prev };
            for (const row of a.accounts as ManagerAccountRow[]) {
              if (next[row.team] === undefined) next[row.team] = row.pin;
            }
            return next;
          });
        }
      }
    } catch {
      // Ignore transient error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
    const poll = setInterval(loadDashboard, 5000);
    return () => clearInterval(poll);
  }, [loadDashboard]);

  const awaitingApproval = useMemo(
    () => auctions.filter((a) => a.status === "awaiting_approval"),
    [auctions]
  );
  const activeWithBids = useMemo(
    () => auctions.filter((a) => a.status === "active"),
    [auctions]
  );

  async function runBiddingAction(payload: Record<string, unknown>, idKey: string) {
    setBusyId(idKey);
    setFeedback(null);
    try {
      const res = await fetch("/api/bidding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "অ্যাকশন সম্পন্ন হয়নি।");
      if (Array.isArray(data.auctions)) setAuctions(data.auctions);
      if (Array.isArray(data.wallets)) setWallets(data.wallets);
      if (Array.isArray(data.transactions)) setTransactions(data.transactions);
      setFeedback({ type: "success", text: data.message });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Error executing action",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleSavePin(team: string) {
    const pin = (pinDrafts[team] || "").trim();
    if (pin.length < 3) {
      setFeedback({ type: "error", text: "পিন কমপক্ষে ৩ অক্ষরের হতে হবে।" });
      return;
    }
    setBusyId(`pin_${team}`);
    setFeedback(null);
    try {
      const res = await fetch("/api/manager-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update_pin", team, pin }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "পিন আপডেট হয়নি।");
      setAccounts((prev) =>
        prev.map((a) => (a.team === team ? { ...a, pin } : a))
      );
      setFeedback({ type: "success", text: data.message });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "PIN update error",
      });
    } finally {
      setBusyId(null);
    }
  }

  function copyCredentials(team: string, pin: string) {
    const msg = `🔐 *Blundersliga Bid Account Login*\nTeam: *${team}*\nPIN: *${pin}*\nLink: https://football-points-table-tracker.vercel.app/bidding`;
    navigator.clipboard?.writeText(msg).then(() => {
      setCopiedKey(`cred_${team}`);
      setTimeout(() => setCopiedKey(null), 1800);
    });
  }

  function copyAllCredentials() {
    const lines = [
      "🔐 *BLUNDERSLIGA — ALL TEAM BID ACCOUNTS*",
      "Link: https://football-points-table-tracker.vercel.app/bidding",
      "",
      ...accounts.map((a, i) => `${i + 1}. *${a.team}* — PIN: \`${a.pin}\``),
    ].join("\n");
    navigator.clipboard?.writeText(lines).then(() => {
      setCopiedKey("all_creds");
      setTimeout(() => setCopiedKey(null), 2000);
    });
  }

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center rounded-3xl border border-slate-800 bg-[#0c1424]/90 p-16 text-center">
        <Loader2 className="h-8 w-8 animate-spin text-emerald-400 mb-3" />
        <p className="text-sm font-semibold text-slate-300">
          অ্যাডমিন ড্যাশবোর্ড লোড হচ্ছে...
        </p>
      </div>
    );
  }

  if (authChecked && !isAdmin) {
    return (
      <>
        <div className="rounded-3xl border border-emerald-500/30 bg-[#0c1424]/90 p-10 text-center space-y-4 shadow-2xl">
          <Shield className="mx-auto h-12 w-12 text-emerald-400" />
          <h1 className="text-2xl font-black text-white">
            Admin Dashboard (শুধুমাত্র অ্যাডমিন)
          </h1>
          <p className="text-sm text-slate-300 max-w-md mx-auto">
            লাস্ট বিড অ্যাপ্রুভ, ম্যানেজার অ্যাকাউন্ট পাসওয়ার্ড ম্যানেজ ও ওয়ালেট কন্ট্রোল করতে অ্যাডমিন লগইন করুন।
          </p>
          <button
            type="button"
            onClick={() => setShowAuthModal(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-6 py-3 text-sm font-black text-slate-950 hover:from-emerald-400 hover:to-teal-400 transition cursor-pointer shadow-lg shadow-emerald-500/25"
          >
            <Shield className="h-4 w-4" />
            <span>অ্যাডমিন লগইন করুন</span>
          </button>
        </div>
        <AdminAuthModal
          isOpen={showAuthModal}
          onClose={() => setShowAuthModal(false)}
          onSuccess={() => {
            setIsAdmin(true);
            window.location.reload();
          }}
        />
      </>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <section className="rounded-3xl border border-emerald-500/35 bg-gradient-to-br from-[#0c201a]/95 via-[#0c1424]/95 to-[#070c16]/95 p-5 sm:p-7 shadow-2xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 text-[11px] font-bold text-emerald-300">
              <Shield className="h-3.5 w-3.5" />
              <span>Blundersliga Master Control Center</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white">
              Admin Dashboard — Bid Approvals &amp; Accounts
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              যার <strong className="text-amber-300">লাস্ট বিড</strong> থাকবে এখান থেকে ১ ক্লিকে{" "}
              <strong className="text-emerald-300">Approve</strong> করলেই টাকা কাটবে, আগের মালিকের অ্যাকাউন্টে যোগ হবে এবং স্কোয়াড অটো আপডেট হবে।
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={loadDashboard}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/90 hover:bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-200 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5 text-emerald-400" />
              <span>রিফ্রেশ</span>
            </button>
            <Link
              href="/bidding"
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 px-3.5 py-2 text-xs font-black text-slate-950 transition"
            >
              <Gavel className="h-3.5 w-3.5" />
              <span>Bidding Room</span>
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-3.5 py-2 text-xs font-bold text-emerald-300 transition"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Upload Match</span>
            </Link>
            <Link
              href="/squads"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 hover:bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-200 transition"
            >
              <Users className="h-3.5 w-3.5 text-sky-400" />
              <span>Squads</span>
            </Link>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-amber-500/40 bg-amber-950/30 p-3.5">
            <p className="text-[11px] font-bold text-amber-200/80">
              অ্যাপ্রুভালের অপেক্ষায় (Last Bid)
            </p>
            <p className="text-2xl font-black text-amber-300 tabular-nums mt-0.5">
              {awaitingApproval.length}
            </p>
          </div>
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/25 p-3.5">
            <p className="text-[11px] font-bold text-emerald-200/80">
              চলমান লাইভ অকশন
            </p>
            <p className="text-2xl font-black text-emerald-300 tabular-nums mt-0.5">
              {activeWithBids.length}
            </p>
          </div>
          <div className="rounded-2xl border border-sky-500/30 bg-sky-950/25 p-3.5">
            <p className="text-[11px] font-bold text-sky-200/80">
              ম্যানেজার অ্যাকাউন্ট
            </p>
            <p className="text-2xl font-black text-sky-300 tabular-nums mt-0.5">
              {accounts.length}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-[#0a1220]/90 p-3.5">
            <p className="text-[11px] font-bold text-slate-400">
              মোট সম্পন্ন ট্রান্সফার
            </p>
            <p className="text-2xl font-black text-white tabular-nums mt-0.5">
              {transactions.length}
            </p>
          </div>
        </div>
      </section>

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

      {/* 1. LAST BID APPROVAL QUEUE */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg sm:text-xl font-black text-white flex items-center gap-2">
            <Gavel className="h-5 w-5 text-amber-400" />
            <span>
              লাস্ট বিড অ্যাপ্রুভাল কিউ ({awaitingApproval.length + activeWithBids.length})
            </span>
          </h2>
          <Link
            href="/bidding"
            className="text-xs font-bold text-amber-300 hover:text-amber-200"
          >
            + নতুন বিড চালু করুন →
          </Link>
        </div>

        {awaitingApproval.length === 0 && activeWithBids.length === 0 ? (
          <div className="rounded-3xl border border-slate-800 bg-[#0b1322]/85 p-10 text-center space-y-2">
            <CheckCircle2 className="h-10 w-10 text-emerald-500/50 mx-auto" />
            <p className="text-sm font-bold text-slate-200">
              এই মুহূর্তে কোনো পেন্ডিং বিড অ্যাপ্রুভাল নেই
            </p>
            <p className="text-xs text-slate-400">
              Bidding Room থেকে অকশন চালু করলে ম্যানেজারদের লাস্ট বিড এখানে অ্যাপ্রুভালের জন্য দেখাবে।
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {[...awaitingApproval, ...activeWithBids].map((a) => {
              const isAwaiting = a.status === "awaiting_approval";
              const hasLastBid = Boolean(a.highestBidder && a.bids.length > 0);
              const buyerWallet = wallets.find(
                (w) => w.team.toLowerCase() === (a.highestBidder ?? "").toLowerCase()
              );
              const insufficient =
                buyerWallet !== undefined && a.currentBid > buyerWallet.liveBalance;

              return (
                <div
                  key={a.id}
                  className={`rounded-3xl border p-5 space-y-4 shadow-xl ${
                    isAwaiting
                      ? "border-amber-400/70 bg-gradient-to-br from-[#231907]/95 to-[#0c1424]/95"
                      : "border-emerald-500/35 bg-[#0c1424]/95"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        {isAwaiting ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-400/50 px-2.5 py-0.5 text-[10px] font-black text-amber-300">
                            <Clock className="h-3 w-3" />
                            TIME ENDED • APPROVE LAST BID
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/50 px-2.5 py-0.5 text-[10px] font-black text-emerald-300">
                            LIVE BIDDING
                          </span>
                        )}
                        <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-black text-slate-200">
                          {a.position}
                        </span>
                      </div>
                      <h3 className="text-xl font-black text-white mt-1.5">
                        {a.playerName}
                      </h3>
                      {a.fromTeam && (
                        <p className="text-xs text-slate-400">
                          আগের মালিক (Seller):{" "}
                          <strong className="text-slate-200">{a.fromTeam}</strong>
                        </p>
                      )}
                    </div>

                    <div className="text-right tabular-nums">
                      <p className="text-[10px] font-bold text-slate-400 uppercase">
                        Last Bid
                      </p>
                      <p className="text-2xl font-mono font-black text-emerald-300">
                        {a.currentBid}M
                      </p>
                      <p className="text-[10px] font-bold text-amber-300">
                        RC 150%: {a.releaseClause}M
                      </p>
                    </div>
                  </div>

                  {/* Last Bidder Box */}
                  <div className="rounded-2xl border border-slate-800 bg-[#070c16] p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400 font-semibold">
                        সর্বশেষ বিডার (Last Bidder):
                      </span>
                      <span className="font-black text-white text-sm">
                        {a.highestBidder || "এখনও কোনো বিড পড়েনি"}
                      </span>
                    </div>
                    {hasLastBid && (
                      <>
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-400">টাকা ও স্কোয়াড ফ্লো:</span>
                          <span className="font-bold text-emerald-300 text-right">
                            {a.highestBidder} (-{a.currentBid}M, +Player)
                            {a.fromTeam
                              ? ` ← ${a.fromTeam} (+${a.currentBid}M, -Player)`
                              : ""}
                          </span>
                        </div>
                        {buyerWallet && (
                          <div className="flex items-center justify-between text-[11px] tabular-nums">
                            <span className="text-slate-400">
                              {buyerWallet.team} Live Balance:
                            </span>
                            <span
                              className={
                                insufficient
                                  ? "text-rose-400 font-black"
                                  : "text-emerald-400 font-bold"
                              }
                            >
                              {buyerWallet.liveBalance}M{" "}
                              {insufficient ? "(ব্যালেন্স কম!)" : "✓ OK"}
                            </span>
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {/* Mini Bid Trail */}
                  {a.bids.length > 0 && (
                    <div className="space-y-1 max-h-24 overflow-y-auto">
                      {a.bids.slice(0, 4).map((b, i) => (
                        <div
                          key={b.id}
                          className={`flex items-center justify-between rounded-lg px-2.5 py-1 text-[11px] ${
                            i === 0
                              ? "bg-emerald-500/15 text-emerald-200 font-bold"
                              : "bg-slate-900/70 text-slate-400"
                          }`}
                        >
                          <span>
                            {i === 0 ? "👑 " : ""}
                            {b.bidderTeam}
                          </span>
                          <span className="font-mono font-bold tabular-nums">
                            {b.amount}M
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Admin Approve / Reject Actions */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={
                        !hasLastBid ||
                        insufficient ||
                        busyId === `approve_${a.id}`
                      }
                      onClick={() =>
                        runBiddingAction(
                          { action: "approve_last_bid", auctionId: a.id },
                          `approve_${a.id}`
                        )
                      }
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 py-2.5 px-4 text-xs sm:text-sm font-black text-slate-950 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shadow-lg shadow-emerald-500/20"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>
                        Approve Last Bid ({a.highestBidder || "—"} • {a.currentBid}M)
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={busyId === `ext_${a.id}`}
                      onClick={() =>
                        runBiddingAction(
                          {
                            action: "extend_time",
                            auctionId: a.id,
                            extraSeconds: 60,
                          },
                          `ext_${a.id}`
                        )
                      }
                      className="rounded-xl border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/30 px-3 py-2.5 text-xs font-bold text-sky-300 cursor-pointer"
                      title="Reopen / Add +60s"
                    >
                      +1m
                    </button>

                    <button
                      type="button"
                      disabled={busyId === `rej_${a.id}`}
                      onClick={() =>
                        runBiddingAction(
                          { action: "reject_auction", auctionId: a.id },
                          `rej_${a.id}`
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-950/40 hover:bg-rose-900/60 px-3 py-2.5 text-xs font-bold text-rose-300 cursor-pointer"
                    >
                      <XCircle className="h-4 w-4" />
                      <span>Cancel</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 2. ALL 11 MANAGER ACCOUNTS, PINS & QUICK WALLET (+/-) */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-lg sm:text-xl font-black text-white flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-sky-400" />
              <span>সব দলের বিড অ্যাকাউন্ট, পিন ও ওয়ালেট ({accounts.length})</span>
            </h2>
            <p className="text-xs text-slate-400">
              প্রতিটি ম্যানেজারকে তার দলের পিন শেয়ার করুন — শুধু নিজের অ্যাকাউন্ট থেকেই সে বিড করতে পারবে।
            </p>
          </div>
          {accounts.length > 0 && (
            <button
              type="button"
              onClick={copyAllCredentials}
              className="inline-flex items-center gap-1.5 self-start rounded-xl border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-3.5 py-2 text-xs font-bold text-emerald-300 cursor-pointer"
            >
              {copiedKey === "all_creds" ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>সব পিন কপি হয়েছে!</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>সব অ্যাকাউন্ট পিন কপি</span>
                </>
              )}
            </button>
          )}
        </div>

        <div className="rounded-3xl border border-slate-800 bg-[#0b1322]/90 overflow-hidden shadow-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-[#080e1a] text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                  <th className="py-3 px-4">Team / Account</th>
                  <th className="py-3 px-3 text-center">Squad</th>
                  <th className="py-3 px-3 text-right">Live Wallet</th>
                  <th className="py-3 px-3">Quick Wallet (+/-)</th>
                  <th className="py-3 px-4">Account PIN / Password</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs">
                {accounts.map((acc) => {
                  const w = wallets.find((x) => x.team === acc.team);
                  const draftAmt = walletDrafts[acc.team] ?? "20";
                  const atMin = (w?.playerCount ?? 0) <= MIN_SQUAD_PLAYERS;

                  return (
                    <tr key={acc.team} className="hover:bg-slate-900/50">
                      <td className="py-3 px-4 font-extrabold text-white whitespace-nowrap">
                        {acc.team}
                      </td>
                      <td className="py-3 px-3 text-center tabular-nums">
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-black ${
                            atMin
                              ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                              : "bg-slate-800 text-slate-300"
                          }`}
                        >
                          {w?.playerCount ?? 0}P{atMin ? " MIN" : ""}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-black text-emerald-300 tabular-nums whitespace-nowrap">
                        {w?.liveBalance ?? 0}M
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min={1}
                            value={draftAmt}
                            onChange={(e) =>
                              setWalletDrafts((prev) => ({
                                ...prev,
                                [acc.team]: e.target.value,
                              }))
                            }
                            className="w-16 rounded-lg border border-slate-700 bg-[#070c16] px-2 py-1 text-xs font-mono font-bold text-white outline-none focus:border-emerald-400 tabular-nums"
                          />
                          <button
                            type="button"
                            disabled={busyId === `wc_${acc.team}`}
                            onClick={() =>
                              runBiddingAction(
                                {
                                  action: "adjust_wallet",
                                  team: acc.team,
                                  mode: "credit",
                                  amount: Number(draftAmt) || 20,
                                  note: "Admin Dashboard Credit",
                                },
                                `wc_${acc.team}`
                              )
                            }
                            className="inline-flex items-center rounded-lg bg-emerald-500/20 border border-emerald-400/40 hover:bg-emerald-500 hover:text-slate-950 p-1.5 text-emerald-300 cursor-pointer"
                            title="টাকা বাড়ান (+)"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busyId === `wd_${acc.team}`}
                            onClick={() =>
                              runBiddingAction(
                                {
                                  action: "adjust_wallet",
                                  team: acc.team,
                                  mode: "debit",
                                  amount: Number(draftAmt) || 20,
                                  note: "Admin Dashboard Debit",
                                },
                                `wd_${acc.team}`
                              )
                            }
                            className="inline-flex items-center rounded-lg bg-rose-500/20 border border-rose-400/40 hover:bg-rose-500 hover:text-white p-1.5 text-rose-300 cursor-pointer"
                            title="টাকা কমান (-)"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={pinDrafts[acc.team] ?? acc.pin}
                            onChange={(e) =>
                              setPinDrafts((prev) => ({
                                ...prev,
                                [acc.team]: e.target.value,
                              }))
                            }
                            className="w-28 rounded-lg border border-slate-700 bg-[#070c16] px-2.5 py-1 text-xs font-mono font-bold text-amber-300 outline-none focus:border-amber-400"
                          />
                          <button
                            type="button"
                            disabled={busyId === `pin_${acc.team}`}
                            onClick={() => handleSavePin(acc.team)}
                            className="rounded-lg bg-slate-800 hover:bg-emerald-500 hover:text-slate-950 px-2.5 py-1 text-[11px] font-bold text-slate-200 transition cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              copyCredentials(acc.team, pinDrafts[acc.team] ?? acc.pin)
                            }
                            className="rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 p-1.5 text-slate-300 cursor-pointer"
                            title="Copy Team & PIN"
                          >
                            {copiedKey === `cred_${acc.team}` ? (
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 3. RECENT WALLET & TRANSFER LEDGER WITH UNDO */}
      {transactions.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-black text-white flex items-center gap-2">
            <ArrowRightLeft className="h-5 w-5 text-emerald-400" />
            <span>ট্রান্সফার ও ওয়ালেট লেজার ({transactions.length})</span>
          </h2>
          <div className="rounded-3xl border border-slate-800 bg-[#0b1322]/90 overflow-hidden shadow-xl">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 bg-[#080e1a] text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-3">Player / Note</th>
                    <th className="py-3 px-3">Flow</th>
                    <th className="py-3 px-3 text-right">Amount</th>
                    <th className="py-3 px-4 text-right">Undo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-xs">
                  {transactions.slice(0, 20).map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-900/50">
                      <td className="py-2.5 px-4 font-black text-amber-300 uppercase text-[10px]">
                        {tx.type.replace("_", " ")}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-white">
                        {tx.playerName}
                      </td>
                      <td className="py-2.5 px-3 text-slate-300">
                        {tx.toTeam ? `${tx.toTeam}` : ""}
                        {tx.fromTeam && tx.toTeam && tx.fromTeam !== tx.toTeam
                          ? ` ← ${tx.fromTeam}`
                          : !tx.toTeam && tx.fromTeam
                          ? `${tx.fromTeam}`
                          : ""}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-black text-emerald-300 tabular-nums">
                        {tx.amount}M
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            runBiddingAction(
                              { action: "undo_transaction", transactionId: tx.id },
                              `undo_${tx.id}`
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 hover:bg-rose-950/60 hover:border-rose-500/40 px-2 py-1 text-[10px] font-bold text-slate-300 hover:text-rose-300 cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Undo</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
