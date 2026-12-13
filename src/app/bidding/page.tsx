"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  Gavel,
  Timer,
  Plus,
  Search,
  Trophy,
  Trash2,
  CheckCircle2,
  Clock,
  Shield,
  Users,
  AlertCircle,
  Loader2,
  Flame,
  RefreshCw,
  Copy,
  Check,
  Send,
  X,
  Wallet,
  ArrowRightLeft,
  UserMinus,
  RotateCcw,
  KeyRound,
  LogIn,
  LogOut,
  Eye,
  EyeOff,
  ShoppingBag,
  Sparkles,
  ExternalLink,
} from "lucide-react";
import { AdminAuthModal } from "@/components/AdminAuthModal";
import type { BiddingAuctionItem, WalletTransaction } from "@/lib/types";
import type {
  SheetPosition,
  SheetSquadPlayer,
  SheetTeamSquad,
} from "@/lib/sheet-squads";
import type { ManagerWalletAccount } from "@/lib/transfer-engine";

const BIDDING_BACKUP_KEY = "blundersliga_bidding_auctions_v1";
const MIN_SQUAD_PLAYERS = 23;

const POS_BADGE: Record<SheetPosition, string> = {
  GK: "bg-amber-500/20 text-amber-300 border-amber-400/40",
  DEF: "bg-sky-500/20 text-sky-300 border-sky-400/40",
  MID: "bg-emerald-500/20 text-emerald-300 border-emerald-400/40",
  FWD: "bg-rose-500/20 text-rose-300 border-rose-400/40",
};

const DURATION_PRESETS = [
  { label: "30s", seconds: 30 },
  { label: "1m", seconds: 60 },
  { label: "2m", seconds: 120 },
  { label: "5m", seconds: 300 },
  { label: "10m", seconds: 600 },
  { label: "30m", seconds: 1800 },
  { label: "1h", seconds: 3600 },
];

function formatCountdown(msLeft: number): string {
  if (msLeft <= 0) return "00:00";
  const totalSec = Math.ceil(msLeft / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function calcSelfReleaseRefund(price: number): number {
  if (price <= 0) return 0;
  return Math.min(price, 20);
}

function BiddingRoomContent() {
  const searchParams = useSearchParams();

  const [isAdmin, setIsAdmin] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);

  // Authenticated individual Manager Account session
  const [managerTeam, setManagerTeam] = useState<string | null>(null);
  const [loginTeam, setLoginTeam] = useState<string>("");
  const [loginPin, setLoginPin] = useState<string>("");
  const [showLoginPin, setShowLoginPin] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Public Viewer Mode & Filters for Latest Bought Players
  const [viewMode, setViewMode] = useState<"all" | "live" | "bought">("all");
  const [boughtTeamFilter, setBoughtTeamFilter] = useState<string>("ALL");
  const [boughtSearch, setBoughtSearch] = useState<string>("");

  const [auctions, setAuctions] = useState<BiddingAuctionItem[]>([]);
  const [wallets, setWallets] = useState<ManagerWalletAccount[]>([]);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [teams, setTeams] = useState<SheetTeamSquad[]>([]);
  const [allPlayers, setAllPlayers] = useState<SheetSquadPlayer[]>([]);
  const [loading, setLoading] = useState(true);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Admin Console Mode: Timed Auction | 150% Release Clause | Value Boost | Self-Release | Wallet +/-
  const [adminTab, setAdminTab] = useState<
    "auction" | "rc" | "boost" | "release" | "wallet"
  >("auction");
  const [walletAdjTeam, setWalletAdjTeam] = useState<string>("");
  const [walletAdjMode, setWalletAdjMode] = useState<"credit" | "debit">("credit");
  const [walletAdjAmount, setWalletAdjAmount] = useState<number>(50);
  const [walletAdjNote, setWalletAdjNote] = useState<string>("");
  const [playerSearch, setPlayerSearch] = useState("");
  const [playerName, setPlayerName] = useState("");
  const [position, setPosition] = useState<SheetPosition>("FWD");
  const [fromTeam, setFromTeam] = useState("");
  const [originalPrice, setOriginalPrice] = useState<number>(20);
  const [basePrice, setBasePrice] = useState<number>(20);
  const [boostAddAmount, setBoostAddAmount] = useState<number>(20);
  const [durationSeconds, setDurationSeconds] = useState<number>(120);
  const [rcBuyerTeam, setRcBuyerTeam] = useState<string>("");
  const [startingAction, setStartingAction] = useState(false);

  // Per-auction bid inputs
  const [selectedBidderByAuction, setSelectedBidderByAuction] = useState<
    Record<string, string>
  >({});
  const [bidAmountByAuction, setBidAmountByAuction] = useState<
    Record<string, string>
  >({});

  // Pre-fill from query params (/squads "Bid" button or ?view=bought)
  useEffect(() => {
    const qView = searchParams.get("view");
    if (qView === "bought" || qView === "live" || qView === "all") {
      setViewMode(qView);
    }
    const qPlayer = searchParams.get("player");
    const qPos = searchParams.get("pos") as SheetPosition | null;
    const qFrom = searchParams.get("from");
    const qPrice = searchParams.get("price");
    if (qPlayer) {
      setPlayerName(qPlayer);
      if (qPos && ["GK", "DEF", "MID", "FWD"].includes(qPos)) {
        setPosition(qPos);
      }
      if (qFrom) setFromTeam(qFrom);
      if (qPrice && !Number.isNaN(Number(qPrice))) {
        const p = Math.max(20, Math.round(Number(qPrice)));
        setOriginalPrice(p);
        setBasePrice(p);
      }
    }
  }, [searchParams]);

  function applyServerState(data: {
    serverTime?: string;
    auctions?: BiddingAuctionItem[];
    wallets?: ManagerWalletAccount[];
    transactions?: WalletTransaction[];
    teams?: SheetTeamSquad[];
    allPlayers?: SheetSquadPlayer[];
  }) {
    if (data.serverTime) {
      setClockOffsetMs(new Date(data.serverTime).getTime() - Date.now());
    }
    if (Array.isArray(data.auctions)) {
      setAuctions(data.auctions);
      try {
        localStorage.setItem(BIDDING_BACKUP_KEY, JSON.stringify(data.auctions));
      } catch {
        // Ignore
      }
    }
    if (Array.isArray(data.wallets)) setWallets(data.wallets);
    if (Array.isArray(data.transactions)) setTransactions(data.transactions);
    if (Array.isArray(data.teams)) setTeams(data.teams);
    if (Array.isArray(data.allPlayers)) setAllPlayers(data.allPlayers);
  }

  const fetchBiddingState = useCallback(async (adminFlag?: boolean) => {
    try {
      const res = await fetch("/api/bidding", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      applyServerState(data);

      const srvWallets: ManagerWalletAccount[] = Array.isArray(data.wallets)
        ? data.wallets
        : [];
      if (srvWallets.length > 0) {
        setLoginTeam((prev) => prev || srvWallets[0].team);
        setRcBuyerTeam((prev) => prev || srvWallets[0].team);
        setWalletAdjTeam((prev) => prev || srvWallets[0].team);
      }

      if ((!data.auctions || data.auctions.length === 0) && adminFlag) {
        try {
          const cachedRaw = localStorage.getItem(BIDDING_BACKUP_KEY);
          const cached = cachedRaw
            ? (JSON.parse(cachedRaw) as BiddingAuctionItem[])
            : [];
          if (Array.isArray(cached) && cached.length > 0) {
            fetch("/api/bidding", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "sync_backup", auctions: cached }),
            })
              .then((r) => r.json())
              .then((hydrated) => applyServerState(hydrated))
              .catch(() => {});
          }
        } catch {
          // Ignore
        }
      }
    } catch {
      // Keep current UI state on transient glitch
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      let adminFlag = false;
      try {
        const [authRes, mgrRes] = await Promise.all([
          fetch("/api/auth", { cache: "no-store" }),
          fetch("/api/manager-auth", { cache: "no-store" }),
        ]);
        const authData = authRes.ok ? await authRes.json() : { isAdmin: false };
        adminFlag = Boolean(authData.isAdmin);
        if (active) setIsAdmin(adminFlag);

        if (mgrRes.ok) {
          const mgrData = await mgrRes.json();
          if (active) {
            setManagerTeam(mgrData.managerTeam || null);
            if (Array.isArray(mgrData.teams) && mgrData.teams.length > 0) {
              setLoginTeam((prev) => prev || mgrData.teams[0]);
            }
          }
        }
      } catch {
        if (active) setIsAdmin(false);
      }
      if (active) {
        await fetchBiddingState(adminFlag);
      }
    }
    init();

    const pollId = setInterval(() => {
      fetchBiddingState();
    }, 4000);
    const tickId = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);

    return () => {
      active = false;
      clearInterval(pollId);
      clearInterval(tickId);
    };
  }, [fetchBiddingState]);

  const syncedNow = nowMs + clockOffsetMs;

  const loggedInWallet = useMemo(
    () =>
      managerTeam
        ? wallets.find((w) => w.team === managerTeam) ?? null
        : null,
    [wallets, managerTeam]
  );

  async function handleManagerLogin(e: React.FormEvent) {
    e.preventDefault();
    const targetTeam = loginTeam || wallets[0]?.team || "";
    if (!targetTeam || !loginPin.trim()) {
      setFeedback({ type: "error", text: "আপনার দল এবং PIN দিন।" });
      return;
    }
    setAuthSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/manager-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "login",
          team: targetTeam,
          pin: loginPin.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "লগইন ব্যর্থ হয়েছে।");
      setManagerTeam(data.managerTeam || targetTeam);
      setLoginPin("");
      setFeedback({ type: "success", text: data.message });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Login failed",
      });
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handleManagerLogout() {
    setAuthSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/manager-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout" }),
      });
      const data = await res.json();
      setManagerTeam(null);
      setFeedback({ type: "success", text: data.message || "লগআউট সম্পন্ন।" });
    } catch {
      setManagerTeam(null);
    } finally {
      setAuthSubmitting(false);
    }
  }

  const matchingSheetPlayers = useMemo(() => {
    const q = playerSearch.trim().toLowerCase();
    if (!q) return allPlayers.slice(0, 12);
    return allPlayers
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.team.toLowerCase().includes(q) ||
          p.position.toLowerCase().includes(q)
      )
      .slice(0, 15);
  }, [allPlayers, playerSearch]);

  const activeAuctions = useMemo(
    () => auctions.filter((a) => a.status === "active"),
    [auctions]
  );
  const awaitingApprovalAuctions = useMemo(
    () => auctions.filter((a) => a.status === "awaiting_approval"),
    [auctions]
  );
  const completedAuctions = useMemo(
    () =>
      auctions.filter((a) => a.status === "sold" || a.status === "unsold"),
    [auctions]
  );

  // Public Viewer Feed: Latest Bought Players (both Bid Sold & 150% Release Clause)
  const latestBoughtPlayers = useMemo(() => {
    const purchases = transactions.filter(
      (tx) =>
        (tx.type === "auction_sold" || tx.type === "release_clause") &&
        Boolean(tx.toTeam)
    );
    const q = boughtSearch.trim().toLowerCase();
    return purchases.filter((tx) => {
      if (
        boughtTeamFilter !== "ALL" &&
        tx.toTeam?.toLowerCase() !== boughtTeamFilter.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      return (
        tx.playerName.toLowerCase().includes(q) ||
        (tx.toTeam ?? "").toLowerCase().includes(q) ||
        (tx.fromTeam ?? "").toLowerCase().includes(q) ||
        tx.position.toLowerCase().includes(q)
      );
    });
  }, [transactions, boughtTeamFilter, boughtSearch]);

  function copyLatestBoughtSummary() {
    if (latestBoughtPlayers.length === 0) return;
    const lines = [
      "🛒 *BLUNDERSLIGA — LATEST BOUGHT PLAYERS*",
      "",
      ...latestBoughtPlayers.slice(0, 15).map((tx, idx) => {
        const tag = tx.type === "release_clause" ? "RC 150%" : "BID SOLD";
        const fromStr = tx.fromTeam ? ` (from ${tx.fromTeam})` : " (Free Agent)";
        const rc = tx.newReleaseClause ?? Math.round(tx.amount * 1.5);
        return `${idx + 1}. *${tx.playerName}* (${tx.position}) → *${tx.toTeam}*${fromStr} | 💰 *${tx.amount}M* | 🔒 RC 150%: ${rc}M [${tag}]`;
      }),
    ].join("\n");
    navigator.clipboard?.writeText(lines).then(() => {
      setCopiedId("bought_list");
      setTimeout(() => setCopiedId(null), 1800);
    });
  }

  function handleSelectSheetPlayer(p: SheetSquadPlayer) {
    setPlayerName(p.name);
    setPosition(p.position);
    setFromTeam(p.team);
    setOriginalPrice(Math.max(20, p.price || 20));
    setBasePrice(Math.max(20, p.price || 20));
    setPlayerSearch("");
  }

  function copyAuctionSummary(a: BiddingAuctionItem) {
    const finalAmt = a.currentBid;
    const selfRef = a.selfReleaseRefund ?? calcSelfReleaseRefund(finalAmt);
    const lines = [
      `🏆 *BLUNDERSLIGA BIDDING ${a.status === "sold" ? "SOLD" : "LIVE"}*`,
      `⚽ Player: *${a.playerName}* (${a.position})`,
      a.highestBidder
        ? `👑 Winner/Leader: *${a.highestBidder}*`
        : `👑 Leader: No bids yet`,
      a.fromTeam ? `📤 Previous Club: ${a.fromTeam}` : "",
      `💰 Budget: *${finalAmt}M*`,
      `🔒 Release Clause (150%): *${a.releaseClause}M*`,
      `↩️ Self-Release Refund: *+${selfRef}M* (Loss: ${Math.max(0, finalAmt - selfRef)}M)`,
    ]
      .filter(Boolean)
      .join("\n");
    navigator.clipboard?.writeText(lines).then(() => {
      setCopiedId(a.id);
      setTimeout(() => setCopiedId(null), 1800);
    });
  }

  async function handleStartAuction(e: React.FormEvent) {
    e.preventDefault();
    if (!playerName.trim()) {
      setFeedback({ type: "error", text: "প্লেয়ারের নাম দিন অথবা লিস্ট থেকে সিলেক্ট করুন।" });
      return;
    }
    setStartingAction(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/bidding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "start_auction",
          playerName: playerName.trim(),
          position,
          fromTeam: fromTeam.trim() || null,
          originalPrice,
          basePrice,
          durationSeconds,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "অকশন শুরু করা যায়নি।");
      applyServerState(data);
      setFeedback({ type: "success", text: data.message });
      setPlayerName("");
      setFromTeam("");
      setOriginalPrice(20);
      setBasePrice(20);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Error starting auction",
      });
    } finally {
      setStartingAction(false);
    }
  }

  async function handleTriggerReleaseClause(e: React.FormEvent) {
    e.preventDefault();
    if (!playerName.trim() || !fromTeam.trim() || !rcBuyerTeam.trim()) {
      setFeedback({
        type: "error",
        text: "প্লেয়ার, আগের মালিক এবং ক্রেতা দল (Buyer) সিলেক্ট করুন।",
      });
      return;
    }
    setStartingAction(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/bidding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "trigger_release_clause",
          playerName: playerName.trim(),
          position,
          fromTeam: fromTeam.trim(),
          toTeam: rcBuyerTeam.trim(),
          originalPrice,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Release Clause সফল হয়নি।");
      applyServerState(data);
      setFeedback({ type: "success", text: data.message });
      setPlayerName("");
      setFromTeam("");
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Release Clause error",
      });
    } finally {
      setStartingAction(false);
    }
  }

  async function handleBoostPlayerValue(e: React.FormEvent) {
    e.preventDefault();
    if (!playerName.trim() || !fromTeam.trim()) {
      setFeedback({ type: "error", text: "লিস্ট থেকে প্লেয়ার ও তার দল সিলেক্ট করুন।" });
      return;
    }
    setStartingAction(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/bidding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "boost_player_value",
          playerName: playerName.trim(),
          position,
          fromTeam: fromTeam.trim(),
          originalPrice,
          addAmount: boostAddAmount,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "ভ্যালু বাড়ানো যায়নি।");
      applyServerState(data);
      setFeedback({ type: "success", text: data.message });
      setPlayerName("");
      setFromTeam("");
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Value boost error",
      });
    } finally {
      setStartingAction(false);
    }
  }

  async function handleAdjustWallet(e: React.FormEvent) {
    e.preventDefault();
    const targetTeam = walletAdjTeam || wallets[0]?.team || "";
    if (!targetTeam) {
      setFeedback({ type: "error", text: "আগে একটি দল সিলেক্ট করুন।" });
      return;
    }
    setStartingAction(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/bidding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "adjust_wallet",
          team: targetTeam,
          mode: walletAdjMode,
          amount: walletAdjAmount,
          note: walletAdjNote.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "ওয়ালেট আপডেট করা যায়নি।");
      applyServerState(data);
      setFeedback({ type: "success", text: data.message });
      setWalletAdjNote("");
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Wallet adjustment error",
      });
    } finally {
      setStartingAction(false);
    }
  }

  async function handleSelfRelease(e: React.FormEvent) {
    e.preventDefault();
    if (!playerName.trim() || !fromTeam.trim()) {
      setFeedback({ type: "error", text: "লিস্ট থেকে প্লেয়ার ও তার দল সিলেক্ট করুন।" });
      return;
    }
    setStartingAction(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/bidding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "self_release_player",
          playerName: playerName.trim(),
          position,
          fromTeam: fromTeam.trim(),
          originalPrice,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "রিলিজ করা যায়নি।");
      applyServerState(data);
      setFeedback({ type: "success", text: data.message });
      setPlayerName("");
      setFromTeam("");
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Self-release error",
      });
    } finally {
      setStartingAction(false);
    }
  }

  async function handlePlaceOrRequestBid(
    auction: BiddingAuctionItem,
    explicitAmount?: number
  ) {
    const bidderTeam = isAdmin
      ? selectedBidderByAuction[auction.id] || wallets[0]?.team || ""
      : managerTeam || "";

    const minNext =
      auction.bids.length === 0 ? auction.basePrice : auction.currentBid + 5;
    const rawAmt =
      explicitAmount !== undefined
        ? explicitAmount
        : Number(bidAmountByAuction[auction.id] || minNext);

    if (!isAdmin && !managerTeam) {
      setFeedback({
        type: "error",
        text: "বিড করার আগে আপনার দলের নিজস্ব অ্যাকাউন্টে লগইন করুন!",
      });
      document
        .getElementById("manager-login-card")
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    if (!bidderTeam) {
      setFeedback({ type: "error", text: "আগে বিড করার দল সিলেক্ট করুন।" });
      return;
    }

    setSubmittingId(auction.id);
    setFeedback(null);
    try {
      const res = await fetch("/api/bidding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isAdmin
            ? {
                action: "place_bid",
                auctionId: auction.id,
                bidderTeam,
                amount: Math.round(rawAmt),
              }
            : {
                action: "manager_bid",
                auctionId: auction.id,
                amount: Math.round(rawAmt),
              }
        ),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "বিড দেওয়া যায়নি।");
      applyServerState(data);
      setBidAmountByAuction((prev) => ({
        ...prev,
        [auction.id]: String(Math.round(rawAmt) + 5),
      }));
      setFeedback({ type: "success", text: data.message });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "বিড করতে সমস্যা হয়েছে।",
      });
    } finally {
      setSubmittingId(null);
    }
  }

  async function handleReviewOffer(
    action: "approve_bid_request" | "reject_bid_request",
    auctionId: string,
    offerId: string
  ) {
    setSubmittingId(offerId);
    setFeedback(null);
    try {
      const res = await fetch("/api/bidding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, auctionId, offerId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "অ্যাকশন ব্যর্থ হয়েছে।");
      applyServerState(data);
      setFeedback({ type: "success", text: data.message });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Offer review error",
      });
    } finally {
      setSubmittingId(null);
    }
  }

  async function handleAdminAction(
    action:
      | "extend_time"
      | "close_auction"
      | "approve_last_bid"
      | "reject_auction"
      | "delete_auction"
      | "clear_completed"
      | "undo_transaction",
    targetId?: string,
    extraSeconds?: number
  ) {
    setSubmittingId(targetId || action);
    setFeedback(null);
    try {
      const res = await fetch("/api/bidding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          auctionId: action !== "undo_transaction" ? targetId : undefined,
          transactionId: action === "undo_transaction" ? targetId : undefined,
          extraSeconds,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "অ্যাকশন সম্পন্ন করা যায়নি।");
      applyServerState(data);
      setFeedback({ type: "success", text: data.message });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Action failed",
      });
    } finally {
      setSubmittingId(null);
    }
  }

  const rcPreviewFee = Math.round(originalPrice * 1.5);
  const selfRelPreviewRefund = calcSelfReleaseRefund(originalPrice);
  const selfRelPreviewLoss = Math.max(0, originalPrice - selfRelPreviewRefund);

  return (
    <div className="space-y-6 pb-12">
      {/* Header Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-amber-500/35 bg-gradient-to-br from-[#1b1508]/95 via-[#0e1526]/95 to-[#070c16]/95 p-5 sm:p-7 shadow-2xl backdrop-blur-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-[11px] font-bold text-amber-300">
              <Gavel className="h-3.5 w-3.5" />
              <span>Blundersliga Transfer &amp; Bidding Accounts</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
              Live Bidding Room &amp; Manager Wallets
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              প্রতিটি দল নিজের অ্যাকাউন্ট ব্যালেন্স অনুযায়ী বিড করতে পারবে।{" "}
              <strong className="text-amber-300">100M প্লেয়ার 150M-এ বিক্রি হলে</strong>{" "}
              ক্রেতার <strong className="text-rose-300">-150M</strong> ও স্কোয়াডে যুক্ত এবং আগের মালিকের{" "}
              <strong className="text-emerald-300">+150M</strong> ও স্কোয়াড থেকে ফাঁকা হবে।{" "}
              <strong className="text-sky-300">Min Squad: 23 Players</strong>।
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => fetchBiddingState(isAdmin)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 hover:bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-200 transition cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5 text-emerald-400" />
              <span>রিফ্রেশ</span>
            </button>
            <Link
              href="/squads"
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-3.5 py-2 text-xs font-bold text-emerald-300 transition"
            >
              <Users className="h-3.5 w-3.5" />
              <span>লাইভ Squads ({teams.length})</span>
            </Link>
            {isAdmin ? (
              <Link
                href="/admin"
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 px-3.5 py-2 text-xs font-black text-slate-950 transition shadow-lg shadow-emerald-500/25"
              >
                <Shield className="h-3.5 w-3.5" />
                <span>Admin Dashboard</span>
                {awaitingApprovalAuctions.length > 0 && (
                  <span className="rounded-full bg-slate-950 text-amber-300 px-1.5 py-0.5 text-[10px] font-black tabular-nums">
                    {awaitingApprovalAuctions.length}
                  </span>
                )}
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 px-3.5 py-2 text-xs font-bold text-amber-300 transition cursor-pointer"
              >
                <Shield className="h-3.5 w-3.5" />
                <span>অ্যাডমিন লগইন</span>
              </button>
            )}
          </div>
        </div>

        {/* Public View Mode Switcher */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-4">
          <div className="inline-flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-800 bg-[#070c16]/90 p-1">
            <button
              type="button"
              onClick={() => setViewMode("all")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                viewMode === "all"
                  ? "bg-amber-500 text-slate-950 shadow"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>সব দেখুন</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("live")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                viewMode === "live"
                  ? "bg-rose-500 text-white shadow"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <Flame className="h-3.5 w-3.5" />
              <span>লাইভ বিডিং ({activeAuctions.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("bought")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                viewMode === "bought"
                  ? "bg-emerald-500 text-slate-950 shadow"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              <span>
                সর্বশেষ কেনা প্লেয়ার — Viewers ({latestBoughtPlayers.length})
              </span>
            </button>
          </div>

          <span className="text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
            <Eye className="h-3.5 w-3.5 text-emerald-400" />
            <span>পাবলিক ভিউ: সবাই লগইন ছাড়াই লাইভ ও কেনা প্লেয়ার দেখতে পারবেন</span>
          </span>
        </div>

        {/* Rules Strip */}
        <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-amber-500/30 bg-amber-950/25 p-3">
            <p className="text-[10px] font-bold text-amber-200/75">
              Release Clause (150%)
            </p>
            <p className="text-xs sm:text-sm font-black text-amber-300 mt-1">
              Buyer -150% → Seller +150%
            </p>
          </div>
          <div className="rounded-2xl border border-sky-500/30 bg-sky-950/25 p-3">
            <p className="text-[10px] font-bold text-sky-200/75">
              Self-Release (Base 20M)
            </p>
            <p className="text-xs sm:text-sm font-black text-sky-300 mt-1">
              20M রিফান্ড (বাকিটা লস)
            </p>
          </div>
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/25 p-3">
            <p className="text-[10px] font-bold text-emerald-200/75">
              অটো স্কোয়াড ট্রান্সফার
            </p>
            <p className="text-xs sm:text-sm font-black text-emerald-300 mt-1">
              Buyer +Player • Seller -Player
            </p>
          </div>
          <div className="rounded-2xl border border-rose-500/30 bg-rose-950/25 p-3">
            <p className="text-[10px] font-bold text-rose-200/75">
              মিনিমাম স্কোয়াড রুল
            </p>
            <p className="text-xs sm:text-sm font-black text-rose-300 mt-1">
              কমপক্ষে {MIN_SQUAD_PLAYERS} জন প্লেয়ার বাধ্যতামূলক
            </p>
          </div>
        </div>
      </section>

      {/* MANAGER ACCOUNT LOGIN & LIVE WALLET BALANCES */}
      <section
        id="manager-login-card"
        className="rounded-3xl border border-slate-800/90 bg-[#0b1322]/90 p-4 sm:p-5 shadow-xl space-y-4"
      >
        {/* Top bar: Authenticated Manager Account OR Login Form */}
        {managerTeam ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-emerald-500/40 bg-gradient-to-r from-emerald-950/50 via-teal-950/30 to-[#0a1322] p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 shrink-0">
                <KeyRound className="h-5 w-5" />
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300/80">
                  ভেরিফায়েড ম্যানেজার বিড অ্যাকাউন্ট
                </p>
                <div className="flex flex-wrap items-center gap-2 mt-0.5">
                  <span className="text-base sm:text-lg font-black text-white">
                    {managerTeam}
                  </span>
                  {loggedInWallet && (
                    <>
                      <span className="rounded-lg bg-emerald-500/20 border border-emerald-400/40 px-2 py-0.5 text-xs font-mono font-black text-emerald-300 tabular-nums">
                        Balance: {loggedInWallet.liveBalance}M
                      </span>
                      <span className="rounded-lg bg-slate-800 px-2 py-0.5 text-[11px] font-bold text-slate-300 tabular-nums">
                        Squad: {loggedInWallet.playerCount} Players
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>
            <button
              type="button"
              disabled={authSubmitting}
              onClick={handleManagerLogout}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-950/40 hover:bg-rose-900/60 px-3.5 py-2 text-xs font-bold text-rose-200 transition cursor-pointer shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>অ্যাকাউন্ট লগআউট</span>
            </button>
          </div>
        ) : (
          <form
            onSubmit={handleManagerLogin}
            className="rounded-2xl border border-sky-500/30 bg-gradient-to-r from-[#0c1a30]/90 via-[#0a1426]/90 to-[#08101f]/90 p-4 space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-sky-400 shrink-0" />
                <h2 className="text-sm sm:text-base font-black text-white">
                  নিজের দলের বিড অ্যাকাউন্ট লগইন (Manager Login)
                </h2>
              </div>
              <span className="text-[11px] text-slate-400">
                প্রতিটি দলের আলাদা অ্যাকাউন্ট ও PIN (পিন না জানলে অ্যাডমিনের কাছে নিন)
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-5">
                <label className="text-[10px] font-bold text-slate-400 block mb-1">
                  আপনার দল সিলেক্ট করুন
                </label>
                <select
                  value={loginTeam || wallets[0]?.team || ""}
                  onChange={(e) => setLoginTeam(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-[#080f1d] px-3 py-2.5 text-xs font-bold text-white outline-none focus:border-sky-400"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.team}>
                      {w.team} (Live Bal: {w.liveBalance}M • {w.playerCount}P)
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-4">
                <label className="text-[10px] font-bold text-slate-400 block mb-1">
                  অ্যাকাউন্ট PIN / পাসওয়ার্ড
                </label>
                <div className="relative">
                  <input
                    type={showLoginPin ? "text" : "password"}
                    value={loginPin}
                    onChange={(e) => setLoginPin(e.target.value)}
                    placeholder="আপনার দলের PIN লিখুন"
                    className="w-full rounded-xl border border-slate-700 bg-[#080f1d] pl-3 pr-9 py-2.5 text-xs font-bold text-white placeholder:text-slate-500 outline-none focus:border-sky-400"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPin((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                    aria-label="Toggle PIN visibility"
                  >
                    {showLoginPin ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
              <div className="sm:col-span-3">
                <button
                  type="submit"
                  disabled={authSubmitting || wallets.length === 0}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-500 to-emerald-500 hover:from-sky-400 hover:to-emerald-400 py-2.5 px-4 text-xs font-black text-slate-950 transition shadow-lg shadow-sky-500/20 cursor-pointer disabled:opacity-50"
                >
                  {authSubmitting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <LogIn className="h-3.5 w-3.5" />
                  )}
                  <span>লগইন করে বিড করুন</span>
                </button>
              </div>
            </div>
          </form>
        )}

        {/* All Teams Live Wallets Overview Strip */}
        {wallets.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wallet className="h-4 w-4 text-emerald-400" />
                <h3 className="text-xs sm:text-sm font-black text-slate-200">
                  সব দলের লাইভ ওয়ালেট ব্যালেন্স ({wallets.length} Teams)
                </h3>
              </div>
              <span className="text-[10px] text-slate-400">
                Min Squad: {MIN_SQUAD_PLAYERS}P
              </span>
            </div>

            <div className="flex gap-2.5 overflow-x-auto snap-x snap-mandatory no-scrollbar pb-1 -mx-1 px-1">
              {wallets.map((w) => {
                const isMine = managerTeam === w.team;
                const atMin = w.playerCount <= MIN_SQUAD_PLAYERS;
                return (
                  <div
                    key={w.id}
                    className={`snap-start shrink-0 rounded-2xl p-3 text-left transition-all border min-w-[162px] ${
                      isMine
                        ? "bg-gradient-to-br from-emerald-500/25 via-teal-500/15 to-[#0c1424] border-emerald-400 shadow-[0_0_20px_-4px_rgba(16,185,129,0.4)]"
                        : "bg-[#080e1a] border-slate-800"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-xs font-black text-white truncate max-w-[110px]">
                        {w.team}
                      </span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[9px] font-black tabular-nums ${
                          atMin
                            ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                            : "bg-slate-800 text-slate-300"
                        }`}
                        title={`Squad size: ${w.playerCount} (Min ${MIN_SQUAD_PLAYERS})`}
                      >
                        {w.playerCount}P{atMin ? " MIN" : ""}
                      </span>
                    </div>
                    <div className="mt-2 flex items-baseline justify-between gap-1">
                      <span
                        className={`text-lg font-mono font-black tabular-nums ${
                          w.liveBalance > 0 ? "text-emerald-400" : "text-rose-400"
                        }`}
                      >
                        {w.liveBalance}M
                      </span>
                      {w.delta !== 0 && (
                        <span
                          className={`text-[10px] font-mono font-extrabold tabular-nums ${
                            w.delta > 0 ? "text-emerald-300" : "text-rose-300"
                          }`}
                        >
                          {w.delta > 0 ? `+${w.delta}M` : `${w.delta}M`}
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-400 mt-0.5 tabular-nums">
                      {isMine ? "✓ আপনার অ্যাকাউন্ট" : `Sheet: ${w.sheetBalance}M`}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* PUBLIC VIEWER SHOWCASE: LATEST BOUGHT PLAYERS (EVERYONE CAN SEE!) */}
      {(viewMode === "all" || viewMode === "bought") && (
        <section
          id="latest-bought-viewer"
          className="rounded-3xl border border-emerald-500/35 bg-gradient-to-br from-[#0a1d1a]/95 via-[#0b1322]/95 to-[#070c16]/95 p-5 sm:p-6 shadow-2xl space-y-4"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-black text-emerald-300">
                <Eye className="h-3 w-3" />
                <span>PUBLIC VIEWER BOARD • সর্বশেষ কেনা প্লেয়ার</span>
              </div>
              <h2 className="text-lg sm:text-xl font-black text-white flex items-center gap-2">
                <ShoppingBag className="h-5 w-5 text-emerald-400" />
                <span>
                  সর্বশেষ কেনা প্লেয়ারসমূহ ({latestBoughtPlayers.length})
                </span>
              </h2>
              <p className="text-xs text-slate-300">
                কোন দল কাকে কত দামে কিনেছে এবং নতুন 150% Release Clause কত — সবাই এখান থেকে লাইভ দেখতে পারবেন।
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={boughtSearch}
                  onChange={(e) => setBoughtSearch(e.target.value)}
                  placeholder="প্লেয়ার বা দল খুঁজুন..."
                  className="w-44 sm:w-48 rounded-xl border border-slate-700 bg-[#070c16] pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-slate-500 outline-none focus:border-emerald-400"
                />
              </div>
              <select
                value={boughtTeamFilter}
                onChange={(e) => setBoughtTeamFilter(e.target.value)}
                className="rounded-xl border border-slate-700 bg-[#070c16] px-2.5 py-1.5 text-xs font-bold text-slate-200 outline-none focus:border-emerald-400"
              >
                <option value="ALL">সব দল (All Buyers)</option>
                {wallets.map((w) => (
                  <option key={w.id} value={w.team}>
                    {w.team}
                  </option>
                ))}
              </select>
              {latestBoughtPlayers.length > 0 && (
                <button
                  type="button"
                  onClick={copyLatestBoughtSummary}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-3 py-1.5 text-xs font-bold text-emerald-300 transition cursor-pointer"
                >
                  {copiedId === "bought_list" ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      <span>কপি হয়েছে</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>লিস্ট কপি</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Smart Market Summary Strip */}
          {latestBoughtPlayers.length > 0 && (() => {
            const totalVol = latestBoughtPlayers.reduce((s, t) => s + t.amount, 0);
            const topDeal = [...latestBoughtPlayers].sort((a, b) => b.amount - a.amount)[0];
            const buyerCounts = new Map<string, number>();
            for (const t of latestBoughtPlayers) {
              if (t.toTeam) {
                buyerCounts.set(t.toTeam, (buyerCounts.get(t.toTeam) ?? 0) + 1);
              }
            }
            const topBuyer = [...buyerCounts.entries()].sort((a, b) => b[1] - a[1])[0];
            return (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="rounded-2xl border border-amber-500/30 bg-amber-950/20 px-3.5 py-2.5">
                  <p className="text-[10px] font-bold text-amber-300/80 uppercase">
                    সবচেয়ে দামি সাইনিং (Top Deal)
                  </p>
                  <p className="text-xs sm:text-sm font-black text-white truncate mt-0.5">
                    {topDeal.playerName} →{" "}
                    <span className="text-amber-300">{topDeal.amount}M</span>{" "}
                    <span className="text-[11px] font-semibold text-slate-400">
                      ({topDeal.toTeam})
                    </span>
                  </p>
                </div>
                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/20 px-3.5 py-2.5">
                  <p className="text-[10px] font-bold text-emerald-300/80 uppercase">
                    মোট ট্রান্সফার ভলিউম
                  </p>
                  <p className="text-xs sm:text-sm font-mono font-black text-emerald-300 mt-0.5 tabular-nums">
                    {totalVol}M{" "}
                    <span className="text-[11px] font-sans font-semibold text-slate-400">
                      ({latestBoughtPlayers.length} Players)
                    </span>
                  </p>
                </div>
                <div className="rounded-2xl border border-sky-500/30 bg-sky-950/20 px-3.5 py-2.5">
                  <p className="text-[10px] font-bold text-sky-300/80 uppercase">
                    সর্বোচ্চ ক্রেতা দল (Top Buyer)
                  </p>
                  <p className="text-xs sm:text-sm font-black text-white truncate mt-0.5">
                    {topBuyer ? `${topBuyer[0]} (${topBuyer[1]} জন)` : "—"}
                  </p>
                </div>
              </div>
            );
          })()}

          {latestBoughtPlayers.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-[#070c16]/80 p-8 text-center space-y-1.5">
              <ShoppingBag className="h-9 w-9 text-slate-600 mx-auto" />
              <p className="text-sm font-bold text-slate-200">
                এখনো কোনো প্লেয়ার কনফার্ম হয়ে কেনা হয়নি
              </p>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                বিডিং শেষে অ্যাডমিন লাস্ট বিড কনফার্ম করলে অথবা 150% Release Clause ট্রিগার হলে, সর্বশেষ কেনা প্লেয়ারগুলো সাথে সাথে এখানে দেখা যাবে!
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {(viewMode === "bought"
                ? latestBoughtPlayers
                : latestBoughtPlayers.slice(0, 9)
              ).map((tx, idx) => {
                const newRc = tx.newReleaseClause ?? Math.round(tx.amount * 1.5);
                const selfRef = calcSelfReleaseRefund(tx.amount);
                const isNewest = idx === 0 && boughtTeamFilter === "ALL" && !boughtSearch.trim();
                const boughtTime = new Date(tx.createdAt).toLocaleString("en-GB", {
                  day: "2-digit",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                });
                return (
                  <div
                    key={tx.id}
                    className={`rounded-2xl border p-4 space-y-3 transition ${
                      isNewest
                        ? "border-emerald-400/70 bg-gradient-to-br from-emerald-500/15 via-[#0d172a] to-[#080e1a] shadow-[0_0_24px_-6px_rgba(16,185,129,0.45)]"
                        : "border-slate-800 bg-[#080f1d]/95 hover:border-emerald-500/35"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {isNewest && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500 px-2 py-0.5 text-[9px] font-black text-slate-950 uppercase">
                              <Sparkles className="h-2.5 w-2.5" />
                              LATEST
                            </span>
                          )}
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[9px] font-black ${POS_BADGE[tx.position]}`}
                          >
                            {tx.position}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[9px] font-black border ${
                              tx.type === "release_clause"
                                ? "bg-amber-500/20 text-amber-300 border-amber-400/40"
                                : "bg-emerald-500/20 text-emerald-300 border-emerald-400/40"
                            }`}
                          >
                            {tx.type === "release_clause" ? "RC 150%" : "BID SOLD"}
                          </span>
                        </div>
                        <h3 className="text-base font-black text-white truncate">
                          {tx.playerName}
                        </h3>
                      </div>

                      <div className="text-right shrink-0">
                        <p className="text-[10px] font-bold text-slate-400">
                          কেনা দাম
                        </p>
                        <p className="text-lg font-mono font-black text-emerald-300 tabular-nums">
                          {tx.amount}M
                        </p>
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-800/90 bg-[#060b14] px-3 py-2 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-400">কিনেছে (Buyer):</span>
                        <span className="font-black text-emerald-300 truncate">
                          {tx.toTeam}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-400">আগের দল (From):</span>
                        <span className="font-bold text-slate-200 truncate">
                          {tx.fromTeam || "Free Agent"}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                      <span className="font-bold text-amber-300">
                        RC 150%: {newRc}M
                      </span>
                      <span className="font-semibold text-sky-300">
                        Release: {selfRef}M
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {boughtTime}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {viewMode === "all" && latestBoughtPlayers.length > 9 && (
            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => setViewMode("bought")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-4 py-2 text-xs font-extrabold text-emerald-300 transition cursor-pointer"
              >
                <span>সব {latestBoughtPlayers.length}টি কেনা প্লেয়ার দেখুন →</span>
              </button>
            </div>
          )}
        </section>
      )}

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

      {/* ADMIN CONSOLE: Timed Bidding | 150% Release Clause | Self-Release */}
      {isAdmin && (
        <section className="rounded-3xl border border-amber-500/35 bg-[#0c1424]/95 p-5 sm:p-6 shadow-xl backdrop-blur-xl space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-300">
                <Plus className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-black text-white">
                  অ্যাডমিন ট্রান্সফার ও বিডিং কন্ট্রোল
                </h2>
                <p className="text-[11px] text-slate-400">
                  টাইমড বিডিং চালু, 150% Release Clause ট্রান্সফার, অথবা Self-Release (Min 23 প্লেয়ার রুলসহ)
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 bg-[#070c16] p-1 rounded-xl border border-slate-800 self-start">
              <button
                type="button"
                onClick={() => setAdminTab("auction")}
                className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  adminTab === "auction"
                    ? "bg-amber-500 text-slate-950 shadow"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <Gavel className="h-3.5 w-3.5" />
                <span>Timed Bid</span>
              </button>
              <button
                type="button"
                onClick={() => setAdminTab("rc")}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                  adminTab === "rc"
                    ? "bg-emerald-500 text-slate-950 shadow"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <ArrowRightLeft className="h-3.5 w-3.5" />
                <span>RC 150%</span>
              </button>
              <button
                type="button"
                onClick={() => setAdminTab("boost")}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                  adminTab === "boost"
                    ? "bg-purple-500 text-white shadow"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>+Value</span>
              </button>
              <button
                type="button"
                onClick={() => setAdminTab("release")}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                  adminTab === "release"
                    ? "bg-sky-500 text-slate-950 shadow"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <UserMinus className="h-3.5 w-3.5" />
                <span>Self-Release</span>
              </button>
              <button
                type="button"
                onClick={() => setAdminTab("wallet")}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                  adminTab === "wallet"
                    ? "bg-teal-400 text-slate-950 shadow"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <Wallet className="h-3.5 w-3.5" />
                <span>Wallet +/-</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left: Live Player Picker */}
            <div className="lg:col-span-5 space-y-2.5">
              <label className="text-xs font-bold text-slate-300 block">
                লাইভ স্কোয়াড থেকে প্লেয়ার বাছাই করুন ({allPlayers.length})
              </label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={playerSearch}
                  onChange={(e) => setPlayerSearch(e.target.value)}
                  placeholder="প্লেয়ার বা দলের নাম লিখে খুঁজুন..."
                  className="w-full rounded-xl border border-slate-700 bg-[#070c16] pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-500 outline-none focus:border-amber-400"
                />
              </div>
              <div className="max-h-60 overflow-y-auto rounded-2xl border border-slate-800 bg-[#070b14] divide-y divide-slate-800/70">
                {matchingSheetPlayers.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSelectSheetPlayer(p)}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left hover:bg-amber-500/10 transition cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[9px] font-black shrink-0 ${POS_BADGE[p.position]}`}
                      >
                        {p.position}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">
                          {p.name}
                        </p>
                        <p className="text-[10px] text-slate-400 truncate">
                          {p.team}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <p className="text-[11px] font-extrabold text-emerald-300">
                        {p.price}M
                      </p>
                      <p className="text-[9px] text-amber-300">
                        RC 150%: {p.releaseClause}M
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Right: Active Admin Form */}
            <div className="lg:col-span-7 rounded-2xl border border-slate-800 bg-[#080e1a] p-4">
              {adminTab === "auction" && (
                <form onSubmit={handleStartAuction} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label className="text-[11px] font-bold text-slate-300 block mb-1">
                        প্লেয়ারের নাম *
                      </label>
                      <input
                        type="text"
                        required
                        value={playerName}
                        onChange={(e) => setPlayerName(e.target.value)}
                        placeholder="যেমন: Messi / Cristiano / Mbappe"
                        className="w-full rounded-xl border border-slate-700 bg-[#0d1526] px-3 py-2 text-sm font-bold text-white outline-none focus:border-amber-400"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 block mb-1">
                        পজিশন
                      </label>
                      <select
                        value={position}
                        onChange={(e) =>
                          setPosition(e.target.value as SheetPosition)
                        }
                        className="w-full rounded-xl border border-slate-700 bg-[#0d1526] px-3 py-2 text-sm font-bold text-white outline-none focus:border-amber-400"
                      >
                        <option value="GK">GK</option>
                        <option value="DEF">DEF</option>
                        <option value="MID">MID</option>
                        <option value="FWD">FWD</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 block mb-1">
                        বর্তমান মালিক (থাকলে সে টাকা পাবে)
                      </label>
                      <input
                        type="text"
                        value={fromTeam}
                        onChange={(e) => setFromTeam(e.target.value)}
                        placeholder="Free Agent (খালি রাখুন)"
                        className="w-full rounded-xl border border-slate-700 bg-[#0d1526] px-3 py-2 text-xs font-semibold text-slate-200 outline-none focus:border-amber-400"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 block mb-1">
                        শুরুর বাজেট (Base Price)
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={basePrice}
                        onChange={(e) =>
                          setBasePrice(Math.max(1, Number(e.target.value) || 1))
                        }
                        className="w-full rounded-xl border border-slate-700 bg-[#0d1526] px-3 py-2 text-sm font-black text-emerald-300 outline-none focus:border-amber-400 tabular-nums"
                      />
                    </div>
                    <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 px-3 py-2 flex flex-col justify-center">
                      <span className="text-[10px] font-bold text-amber-300/80">
                        Release Clause (150%)
                      </span>
                      <span className="text-base font-black text-amber-300 tabular-nums">
                        {Math.round(basePrice * 1.5)}M
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                      <Timer className="h-3.5 w-3.5 text-amber-400" />
                      <span>বিডিং সময়সীমা (Countdown Timer)</span>
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {DURATION_PRESETS.map((preset) => (
                        <button
                          key={preset.seconds}
                          type="button"
                          onClick={() => setDurationSeconds(preset.seconds)}
                          className={`rounded-lg px-3 py-1.5 text-xs font-extrabold transition cursor-pointer border ${
                            durationSeconds === preset.seconds
                              ? "bg-amber-500 text-slate-950 border-amber-300"
                              : "bg-slate-900 text-slate-300 border-slate-700 hover:border-amber-500/50"
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                      <div className="flex items-center gap-1.5 ml-1">
                        <input
                          type="number"
                          min={15}
                          max={604800}
                          value={durationSeconds}
                          onChange={(e) =>
                            setDurationSeconds(
                              Math.max(15, Number(e.target.value) || 60)
                            )
                          }
                          className="w-20 rounded-lg border border-slate-700 bg-[#0d1526] px-2 py-1.5 text-xs font-bold text-white outline-none focus:border-amber-400 tabular-nums"
                        />
                        <span className="text-[11px] text-slate-400">সেকেন্ড</span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={startingAction}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 py-3 text-sm font-black text-slate-950 transition shadow-lg shadow-amber-500/25 cursor-pointer disabled:opacity-50"
                  >
                    {startingAction ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Gavel className="h-4 w-4" />
                    )}
                    <span>লাইভ বিডিং চালু করুন</span>
                  </button>
                </form>
              )}

              {adminTab === "rc" && (
                <form onSubmit={handleTriggerReleaseClause} className="space-y-4">
                  <p className="text-xs text-slate-300">
                    কোনো দল অন্য দলের প্লেয়ারের{" "}
                    <strong className="text-amber-300">150% Release Clause</strong>{" "}
                    ট্রিগার করলে ক্রেতার ব্যালেন্স থেকে কাটা হবে, আগের মালিকের অ্যাকাউন্টে যোগ হবে এবং স্কোয়াড অটোমেটিক আপডেট হবে।
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 block mb-1">
                        প্লেয়ার *
                      </label>
                      <input
                        type="text"
                        required
                        value={playerName}
                        onChange={(e) => setPlayerName(e.target.value)}
                        placeholder="লিস্ট থেকে সিলেক্ট করুন"
                        className="w-full rounded-xl border border-slate-700 bg-[#0d1526] px-3 py-2 text-sm font-bold text-white outline-none focus:border-emerald-400"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 block mb-1">
                        আগের মালিক (Seller → +{rcPreviewFee}M)
                      </label>
                      <input
                        type="text"
                        required
                        value={fromTeam}
                        onChange={(e) => setFromTeam(e.target.value)}
                        placeholder="Owner team"
                        className="w-full rounded-xl border border-slate-700 bg-[#0d1526] px-3 py-2 text-sm font-bold text-slate-200 outline-none focus:border-emerald-400"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 block mb-1">
                        ক্রেতা দল (Buyer → -{rcPreviewFee}M)
                      </label>
                      <select
                        value={rcBuyerTeam}
                        onChange={(e) => setRcBuyerTeam(e.target.value)}
                        className="w-full rounded-xl border border-slate-700 bg-[#0d1526] px-3 py-2 text-xs font-bold text-white outline-none focus:border-emerald-400"
                      >
                        {wallets.map((w) => (
                          <option key={w.id} value={w.team}>
                            {w.team} (Bal: {w.liveBalance}M)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 block mb-1">
                        প্লেয়ারের কেনা দাম (100M → RC 150M)
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={originalPrice}
                        onChange={(e) =>
                          setOriginalPrice(
                            Math.max(1, Number(e.target.value) || 20)
                          )
                        }
                        className="w-full rounded-xl border border-slate-700 bg-[#0d1526] px-3 py-2 text-sm font-black text-emerald-300 outline-none focus:border-emerald-400 tabular-nums"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={startingAction}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 py-3 text-sm font-black text-slate-950 transition shadow-lg shadow-emerald-500/25 cursor-pointer disabled:opacity-50"
                  >
                    <ArrowRightLeft className="h-4 w-4" />
                    <span>
                      Release Clause ট্রিগার করুন ({rcPreviewFee}M ট্রান্সফার)
                    </span>
                  </button>
                </form>
              )}

              {adminTab === "boost" && (
                <form onSubmit={handleBoostPlayerValue} className="space-y-4">
                  <p className="text-xs text-slate-300">
                    নিজের প্লেয়ারের উপর বিড করা না গেলেও, মালিক নিজের অ্যাকাউন্ট থেকে{" "}
                    <strong className="text-purple-300">অতিরিক্ত ভ্যালু যোগ করে দাম ও 150% Release Clause বাড়াতে</strong>{" "}
                    পারবে!
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 block mb-1">
                        প্লেয়ার *
                      </label>
                      <input
                        type="text"
                        required
                        value={playerName}
                        onChange={(e) => setPlayerName(e.target.value)}
                        placeholder="লিস্ট থেকে সিলেক্ট করুন"
                        className="w-full rounded-xl border border-slate-700 bg-[#0d1526] px-3 py-2 text-sm font-bold text-white outline-none focus:border-purple-400"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 block mb-1">
                        মালিক দল (Owner → -{boostAddAmount}M)
                      </label>
                      <input
                        type="text"
                        required
                        value={fromTeam}
                        onChange={(e) => setFromTeam(e.target.value)}
                        className="w-full rounded-xl border border-slate-700 bg-[#0d1526] px-3 py-2 text-sm font-bold text-slate-200 outline-none focus:border-purple-400"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 block mb-1">
                        বর্তমান দাম
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={originalPrice}
                        onChange={(e) =>
                          setOriginalPrice(Math.max(0, Number(e.target.value) || 0))
                        }
                        className="w-full rounded-xl border border-slate-700 bg-[#0d1526] px-3 py-2 text-sm font-black text-slate-200 outline-none focus:border-purple-400 tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 block mb-1">
                        যোগ করার অ্যামাউন্ট (+)
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={boostAddAmount}
                        onChange={(e) =>
                          setBoostAddAmount(Math.max(1, Number(e.target.value) || 1))
                        }
                        className="w-full rounded-xl border border-slate-700 bg-[#0d1526] px-3 py-2 text-sm font-black text-purple-300 outline-none focus:border-purple-400 tabular-nums"
                      />
                    </div>
                    <div className="rounded-xl border border-purple-500/35 bg-purple-950/25 px-3 py-2 flex flex-col justify-center">
                      <span className="text-[10px] font-bold text-purple-200/80">
                        নতুন দাম / RC (150%)
                      </span>
                      <span className="text-sm font-black text-purple-200 tabular-nums">
                        {originalPrice + boostAddAmount}M /{" "}
                        <span className="text-amber-300">
                          {Math.round((originalPrice + boostAddAmount) * 1.5)}M
                        </span>
                      </span>
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={startingAction}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-purple-500 to-indigo-500 hover:from-purple-400 hover:to-indigo-400 py-3 text-sm font-black text-white transition shadow-lg shadow-purple-500/25 cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="h-4 w-4" />
                    <span>
                      +{boostAddAmount}M ভ্যালু যোগ করুন (নতুন RC:{" "}
                      {Math.round((originalPrice + boostAddAmount) * 1.5)}M)
                    </span>
                  </button>
                </form>
              )}

              {adminTab === "wallet" && (
                <form onSubmit={handleAdjustWallet} className="space-y-4">
                  <p className="text-xs text-slate-300">
                    যেকোনো দলের ওয়ালেটে অ্যাডমিন সরাসরি{" "}
                    <strong className="text-emerald-300">টাকা বাড়াতে (+)</strong> অথবা{" "}
                    <strong className="text-rose-300">টাকা কমাতে (-)</strong> পারবেন।
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 block mb-1">
                        দল সিলেক্ট করুন *
                      </label>
                      <select
                        value={walletAdjTeam || wallets[0]?.team || ""}
                        onChange={(e) => setWalletAdjTeam(e.target.value)}
                        className="w-full rounded-xl border border-slate-700 bg-[#0d1526] px-3 py-2 text-xs font-bold text-white outline-none focus:border-teal-400"
                      >
                        {wallets.map((w) => (
                          <option key={w.id} value={w.team}>
                            {w.team} (Live Bal: {w.liveBalance}M)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 block mb-1">
                        অ্যাকশন
                      </label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setWalletAdjMode("credit")}
                          className={`rounded-xl py-2 text-xs font-black border transition cursor-pointer ${
                            walletAdjMode === "credit"
                              ? "bg-emerald-500 text-slate-950 border-emerald-300"
                              : "bg-[#0d1526] text-slate-300 border-slate-700"
                          }`}
                        >
                          + বাড়ান (Add)
                        </button>
                        <button
                          type="button"
                          onClick={() => setWalletAdjMode("debit")}
                          className={`rounded-xl py-2 text-xs font-black border transition cursor-pointer ${
                            walletAdjMode === "debit"
                              ? "bg-rose-500 text-white border-rose-300"
                              : "bg-[#0d1526] text-slate-300 border-slate-700"
                          }`}
                        >
                          - কমান (Deduct)
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 block mb-1">
                        টাকার পরিমাণ (M) *
                      </label>
                      <input
                        type="number"
                        min={1}
                        required
                        value={walletAdjAmount}
                        onChange={(e) =>
                          setWalletAdjAmount(
                            Math.max(1, Number(e.target.value) || 1)
                          )
                        }
                        className="w-full rounded-xl border border-slate-700 bg-[#0d1526] px-3 py-2 text-sm font-black text-emerald-300 outline-none focus:border-teal-400 tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 block mb-1">
                        কারণ / নোট (ঐচ্ছিক)
                      </label>
                      <input
                        type="text"
                        value={walletAdjNote}
                        onChange={(e) => setWalletAdjNote(e.target.value)}
                        placeholder="যেমন: Bonus / Penalty / Sheet Sync"
                        className="w-full rounded-xl border border-slate-700 bg-[#0d1526] px-3 py-2 text-xs font-semibold text-white outline-none focus:border-teal-400"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={startingAction}
                    className={`w-full inline-flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-black transition cursor-pointer disabled:opacity-50 ${
                      walletAdjMode === "credit"
                        ? "bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 shadow-lg shadow-emerald-500/25"
                        : "bg-gradient-to-r from-rose-500 to-red-500 hover:from-rose-400 hover:to-red-400 text-white shadow-lg shadow-rose-500/25"
                    }`}
                  >
                    <Wallet className="h-4 w-4" />
                    <span>
                      {walletAdjMode === "credit"
                        ? `+${walletAdjAmount}M ওয়ালেটে যোগ করুন`
                        : `-${walletAdjAmount}M ওয়ালেট থেকে কমান`}
                    </span>
                  </button>
                </form>
              )}

              {adminTab === "release" && (
                <form onSubmit={handleSelfRelease} className="space-y-4">
                  <p className="text-xs text-slate-300">
                    নিজের প্লেয়ার রিলিজ করলে মালিকের অ্যাকাউন্টে{" "}
                    <strong className="text-sky-300">
                      +{selfRelPreviewRefund}M
                    </strong>{" "}
                    (Base 20M) যোগ হবে,{" "}
                    <strong className="text-rose-300">
                      {selfRelPreviewLoss}M লস
                    </strong>{" "}
                    হবে এবং প্লেয়ারটি স্কোয়াড থেকে ফাঁকা হয়ে যাবে (মিনিমাম ২৩ জন থাকা বাধ্যতামূলক)।
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 block mb-1">
                        প্লেয়ার *
                      </label>
                      <input
                        type="text"
                        required
                        value={playerName}
                        onChange={(e) => setPlayerName(e.target.value)}
                        className="w-full rounded-xl border border-slate-700 bg-[#0d1526] px-3 py-2 text-sm font-bold text-white outline-none focus:border-sky-400"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 block mb-1">
                        বর্তমান দল *
                      </label>
                      <input
                        type="text"
                        required
                        value={fromTeam}
                        onChange={(e) => setFromTeam(e.target.value)}
                        className="w-full rounded-xl border border-slate-700 bg-[#0d1526] px-3 py-2 text-sm font-bold text-slate-200 outline-none focus:border-sky-400"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 block mb-1">
                        কেনা বাজেট
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={originalPrice}
                        onChange={(e) =>
                          setOriginalPrice(
                            Math.max(1, Number(e.target.value) || 20)
                          )
                        }
                        className="w-full rounded-xl border border-slate-700 bg-[#0d1526] px-3 py-2 text-sm font-black text-sky-300 outline-none focus:border-sky-400 tabular-nums"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={startingAction}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-cyan-500 hover:from-sky-400 hover:to-cyan-400 py-3 text-sm font-black text-slate-950 transition shadow-lg shadow-sky-500/25 cursor-pointer disabled:opacity-50"
                  >
                    <UserMinus className="h-4 w-4" />
                    <span>
                      রিলিজ কনফার্ম করুন (+{selfRelPreviewRefund}M রিফান্ড)
                    </span>
                  </button>
                </form>
              )}
            </div>
          </div>
        </section>
      )}

      {/* AWAITING ADMIN LAST-BID CONFIRMATION */}
      {(viewMode === "all" || viewMode === "live") &&
        awaitingApprovalAuctions.length > 0 && (
          <section className="rounded-3xl border border-amber-500/45 bg-gradient-to-br from-[#221706]/95 via-[#0e1526]/95 to-[#080d18]/95 p-5 shadow-2xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-amber-500/20 pb-3">
              <div>
                <h2 className="text-base sm:text-lg font-black text-amber-200 flex items-center gap-2">
                  <Clock className="h-5 w-5 text-amber-400 animate-pulse" />
                  <span>
                    সময় শেষ — অ্যাডমিন লাস্ট বিড কনফার্মের অপেক্ষায় (
                    {awaitingApprovalAuctions.length})
                  </span>
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  অ্যাডমিন ড্যাশবোর্ড থেকে লাস্ট বিড অ্যাপ্রুভ করলেই টাকা কাটবে ও প্লেয়ার নতুন দলে যুক্ত হবে।
                </p>
              </div>
              {isAdmin && (
                <Link
                  href="/admin"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-3.5 py-2 text-xs font-black text-slate-950 transition shrink-0"
                >
                  <span>Admin Dashboard-এ যান</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {awaitingApprovalAuctions.map((a) => (
                <div
                  key={a.id}
                  className="rounded-2xl border border-amber-500/35 bg-[#090f1d]/95 p-4 flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="rounded-full bg-amber-500/20 border border-amber-400/50 px-2 py-0.5 text-[10px] font-black text-amber-300">
                          AWAITING APPROVAL
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[9px] font-black ${POS_BADGE[a.position]}`}
                        >
                          {a.position}
                        </span>
                      </div>
                      <h3 className="text-lg font-black text-white mt-1">
                        {a.playerName}
                      </h3>
                      <p className="text-xs text-slate-400">
                        {a.fromTeam ? `আগের দল: ${a.fromTeam}` : "Free Agent"}
                      </p>
                    </div>
                    <div className="text-right tabular-nums">
                      <p className="text-[10px] font-bold text-amber-300/80">
                        লাস্ট বিড
                      </p>
                      <p className="text-xl font-mono font-black text-emerald-300">
                        {a.currentBid}M
                      </p>
                      <p className="text-[10px] font-bold text-amber-300">
                        RC 150%: {a.releaseClause}M
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-emerald-950/20 px-3 py-2 text-xs">
                    <span className="text-slate-300">লাস্ট বিডার (Winner):</span>
                    <span className="font-black text-emerald-300">
                      👑 {a.highestBidder || "—"}
                    </span>
                  </div>

                  {isAdmin && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={submittingId === a.id}
                        onClick={() =>
                          handleAdminAction("approve_last_bid", a.id)
                        }
                        className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 py-2 px-3 text-xs font-black text-slate-950 transition cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Approve Last Bid ({a.currentBid}M)</span>
                      </button>
                      <button
                        type="button"
                        disabled={submittingId === a.id}
                        onClick={() =>
                          handleAdminAction("extend_time", a.id, 60)
                        }
                        className="rounded-xl border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/30 px-3 py-2 text-xs font-bold text-sky-300 cursor-pointer"
                      >
                        +1m
                      </button>
                      <button
                        type="button"
                        disabled={submittingId === a.id}
                        onClick={() =>
                          handleAdminAction("reject_auction", a.id)
                        }
                        className="rounded-xl border border-rose-500/40 bg-rose-950/40 hover:bg-rose-900/60 px-3 py-2 text-xs font-bold text-rose-300 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

      {/* LIVE ACTIVE AUCTIONS */}
      {(viewMode === "all" || viewMode === "live") && (
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg sm:text-xl font-black text-white flex items-center gap-2">
            <Flame className="h-5 w-5 text-amber-400" />
            <span>চলমান লাইভ বিডিং ({activeAuctions.length})</span>
          </h2>
        </div>

        {loading ? (
          <div className="flex items-center justify-center rounded-3xl border border-slate-800 bg-[#0c1322]/80 p-12 text-sm text-slate-300">
            <Loader2 className="h-5 w-5 animate-spin mr-2 text-amber-400" />
            <span>বিডিং রুম লোড হচ্ছে...</span>
          </div>
        ) : activeAuctions.length === 0 ? (
          <div className="rounded-3xl border border-slate-800/90 bg-[#0b1220]/85 p-10 text-center space-y-2">
            <Gavel className="h-10 w-10 text-slate-600 mx-auto" />
            <h3 className="text-base font-bold text-slate-200">
              এই মুহূর্তে কোনো লাইভ বিডিং চালু নেই
            </h3>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              অ্যাডমিন নতুন প্লেয়ারের জন্য টাইমড বিডিং চালু করলে প্রতিটি দল নিজের অ্যাকাউন্টে লগইন করে ব্যালেন্স অনুযায়ী লাইভ বিড করতে পারবে।
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {activeAuctions.map((auction) => {
              const msLeft = new Date(auction.endsAt).getTime() - syncedNow;
              const isExpiredLocally = msLeft <= 0;
              const isUrgent = msLeft > 0 && msLeft <= 15_000;
              const minNextBid =
                auction.bids.length === 0
                  ? auction.basePrice
                  : auction.currentBid + 1;

              const currentBidderChoice = isAdmin
                ? selectedBidderByAuction[auction.id] || wallets[0]?.team || ""
                : managerTeam || "";
              const currentInputVal =
                bidAmountByAuction[auction.id] ??
                String(
                  auction.bids.length === 0
                    ? auction.basePrice
                    : auction.currentBid + 5
                );
              const selectedWalletObj = wallets.find(
                (w) => w.team === currentBidderChoice
              );
              const enteredNum = Number(currentInputVal) || 0;
              const isOverBalance =
                selectedWalletObj !== undefined &&
                enteredNum > selectedWalletObj.liveBalance;
              const isOwnPlayer =
                Boolean(auction.fromTeam) &&
                Boolean(currentBidderChoice) &&
                auction.fromTeam?.toLowerCase() ===
                  currentBidderChoice.toLowerCase();
              const isLeading =
                Boolean(currentBidderChoice) &&
                Boolean(auction.highestBidder) &&
                auction.highestBidder?.toLowerCase() ===
                  currentBidderChoice.toLowerCase();
              const wasOutbid =
                !isLeading &&
                Boolean(currentBidderChoice) &&
                auction.bids.some(
                  (b) =>
                    b.bidderTeam.toLowerCase() ===
                    currentBidderChoice.toLowerCase()
                );
              const uniqueBidders = new Set(
                auction.bids.map((b) => b.bidderTeam.toLowerCase())
              ).size;
              const isHotWar = auction.bids.length >= 4 || uniqueBidders >= 3;
              const projectedRemaining =
                selectedWalletObj !== undefined
                  ? selectedWalletObj.liveBalance - enteredNum
                  : null;
              const isHighSpendWarning =
                !isOverBalance &&
                selectedWalletObj !== undefined &&
                selectedWalletObj.liveBalance > 0 &&
                enteredNum / selectedWalletObj.liveBalance >= 0.8;

              return (
                <div
                  key={auction.id}
                  className={`rounded-3xl border p-5 shadow-2xl backdrop-blur-xl space-y-4 transition ${
                    isUrgent
                      ? "border-rose-500/70 bg-gradient-to-br from-[#230c14]/95 to-[#0b1120]/95"
                      : isLeading
                      ? "border-emerald-400/70 bg-gradient-to-br from-[#0b231c]/95 to-[#0a101d]/95 shadow-[0_0_28px_-6px_rgba(16,185,129,0.35)]"
                      : "border-amber-500/40 bg-gradient-to-br from-[#161524]/95 to-[#0a101d]/95"
                  }`}
                >
                  {/* Top Row: Player Info + Live Timer */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 border border-rose-400/50 px-2 py-0.5 text-[10px] font-black text-rose-300">
                          <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-ping" />
                          LIVE
                        </span>
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[10px] font-black ${POS_BADGE[auction.position]}`}
                        >
                          {auction.position}
                        </span>
                        {isLeading && (
                          <span className="rounded-full bg-emerald-500/20 border border-emerald-400/50 px-2 py-0.5 text-[10px] font-black text-emerald-300">
                            👑 আপনি এগিয়ে আছেন
                          </span>
                        )}
                        {wasOutbid && (
                          <span className="rounded-full bg-rose-500/20 border border-rose-400/50 px-2 py-0.5 text-[10px] font-black text-rose-200 animate-pulse">
                            ⚡ Outbid!
                          </span>
                        )}
                        {isHotWar && (
                          <span className="rounded-full bg-amber-500/20 border border-amber-400/50 px-2 py-0.5 text-[10px] font-black text-amber-300">
                            🔥 Hot ({auction.bids.length} bids • {uniqueBidders} clubs)
                          </span>
                        )}
                        {auction.fromTeam && (
                          <span className="text-[11px] font-semibold text-slate-400">
                            Owner: {auction.fromTeam}
                          </span>
                        )}
                      </div>
                      <h3 className="text-xl sm:text-2xl font-black text-white">
                        {auction.playerName}
                      </h3>
                    </div>

                    <div
                      className={`rounded-2xl border px-3.5 py-2 text-center min-w-[96px] ${
                        isExpiredLocally
                          ? "border-slate-700 bg-slate-900 text-slate-400"
                          : isUrgent
                          ? "border-rose-400 bg-rose-500/20 text-rose-200 animate-pulse"
                          : "border-amber-400/50 bg-amber-500/15 text-amber-200"
                      }`}
                    >
                      <div className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase opacity-80">
                        <Clock className="h-3 w-3" />
                        <span>{isExpiredLocally ? "Ended" : "Time Left"}</span>
                      </div>
                      <p className="text-xl font-mono font-black tracking-wider tabular-nums">
                        {formatCountdown(msLeft)}
                      </p>
                    </div>
                  </div>

                  {/* Draining Progress Bar */}
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800/90">
                    <div
                      className={`h-full rounded-full transition-all duration-700 ${
                        isExpiredLocally
                          ? "bg-slate-600"
                          : isUrgent
                          ? "bg-gradient-to-r from-rose-500 to-red-400"
                          : "bg-gradient-to-r from-emerald-400 via-amber-400 to-orange-400"
                      }`}
                      style={{
                        width: `${Math.max(
                          0,
                          Math.min(
                            100,
                            (msLeft /
                              Math.max(1000, auction.durationSeconds * 1000)) *
                              100
                          )
                        )}%`,
                      }}
                    />
                  </div>

                  {/* Metrics */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/25 p-2.5">
                      <p className="text-[10px] font-bold text-emerald-200/75">
                        {auction.bids.length === 0 ? "Base Price" : "Current Bid"}
                      </p>
                      <p className="text-lg sm:text-xl font-black text-emerald-300 tabular-nums">
                        {auction.currentBid}M
                      </p>
                    </div>
                    <div className="rounded-2xl border border-amber-500/30 bg-amber-950/25 p-2.5">
                      <p className="text-[10px] font-bold text-amber-200/75">
                        RC Trigger (150%)
                      </p>
                      <p className="text-lg sm:text-xl font-black text-amber-300 tabular-nums">
                        {auction.releaseClause}M
                      </p>
                    </div>
                    <div className="rounded-2xl border border-sky-500/30 bg-sky-950/25 p-2.5">
                      <p className="text-[10px] font-bold text-sky-200/75">
                        Self-Release (20M)
                      </p>
                      <p className="text-lg sm:text-xl font-black text-sky-300 tabular-nums">
                        +{auction.selfReleaseRefund ?? calcSelfReleaseRefund(auction.currentBid)}M
                      </p>
                    </div>
                    <div className="rounded-2xl border border-indigo-500/30 bg-indigo-950/25 p-2.5">
                      <p className="text-[10px] font-bold text-indigo-200/75">
                        Leading Team
                      </p>
                      <p className="text-xs sm:text-sm font-black text-white truncate mt-1">
                        {auction.highestBidder || "কোনো বিড নেই"}
                      </p>
                    </div>
                  </div>

                  {/* Pending Player Bid Offers Queue */}
                  {(auction.pendingOffers?.length ?? 0) > 0 && (
                    <div className="rounded-2xl border border-amber-500/40 bg-amber-950/20 p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-extrabold text-amber-300 flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
                          অপেক্ষমান বিড অফার ({auction.pendingOffers!.length})
                        </span>
                        <span className="text-[10px] text-amber-200/70">
                          {isAdmin
                            ? "Approve করলে অফিসিয়াল বিড হবে"
                            : "অ্যাডমিন অ্যাপ্রুভালের অপেক্ষায়"}
                        </span>
                      </div>
                      <div className="space-y-1.5 max-h-36 overflow-y-auto pr-0.5">
                        {auction.pendingOffers!.map((offer) => {
                          const offerWallet = wallets.find(
                            (w) => w.team === offer.bidderTeam
                          );
                          const overBal =
                            offerWallet !== undefined &&
                            offer.amount > offerWallet.liveBalance;
                          return (
                            <div
                              key={offer.id}
                              className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/25 bg-[#0b1220]/90 px-3 py-2 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-extrabold text-white truncate">
                                  {offer.bidderTeam}{" "}
                                  <span className="text-emerald-300 font-mono">
                                    → {offer.amount}M
                                  </span>
                                </p>
                                <p className="text-[10px] text-slate-400 tabular-nums">
                                  RC 150%: {Math.round(offer.amount * 1.5)}M
                                  {offerWallet ? (
                                    <span
                                      className={
                                        overBal
                                          ? " text-rose-400 font-bold"
                                          : " text-emerald-400/80"
                                      }
                                    >
                                      {" "}
                                      • Live Bal: {offerWallet.liveBalance}M
                                    </span>
                                  ) : null}
                                </p>
                              </div>
                              {isAdmin && (
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    disabled={
                                      submittingId === offer.id || overBal
                                    }
                                    onClick={() =>
                                      handleReviewOffer(
                                        "approve_bid_request",
                                        auction.id,
                                        offer.id
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-2.5 py-1 text-[11px] font-black text-slate-950 transition cursor-pointer disabled:opacity-40"
                                  >
                                    <Check className="h-3 w-3" />
                                    <span>Approve</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={submittingId === offer.id}
                                    onClick={() =>
                                      handleReviewOffer(
                                        "reject_bid_request",
                                        auction.id,
                                        offer.id
                                      )
                                    }
                                    className="inline-flex items-center rounded-lg border border-rose-500/40 bg-rose-950/40 hover:bg-rose-900/60 p-1 text-rose-300 transition cursor-pointer disabled:opacity-50"
                                    title="Reject offer"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Bid Controls (Authenticated Manager Account OR Admin) */}
                  {!isExpiredLocally && (
                    <div className="rounded-2xl border border-slate-800 bg-[#080d18] p-3.5 space-y-3">
                      {!isAdmin && !managerTeam ? (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2 text-xs text-slate-300">
                            <KeyRound className="h-4 w-4 text-sky-400 shrink-0" />
                            <span>
                              এই প্লেয়ারে বিড করতে আপনার দলের নিজস্ব অ্যাকাউন্টে লগইন করুন।
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              document
                                .getElementById("manager-login-card")
                                ?.scrollIntoView({
                                  behavior: "smooth",
                                  block: "center",
                                })
                            }
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 px-3.5 py-2 text-xs font-black text-slate-950 transition cursor-pointer shrink-0"
                          >
                            <LogIn className="h-3.5 w-3.5" />
                            <span>ম্যানেজার লগইন</span>
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-extrabold text-slate-200 flex items-center gap-1.5">
                              {isAdmin ? (
                                <>
                                  <Shield className="h-3.5 w-3.5 text-emerald-400" />
                                  <span>অ্যাডমিন সরাসরি বিড যোগ করুন</span>
                                </>
                              ) : (
                                <>
                                  <Send className="h-3.5 w-3.5 text-emerald-400" />
                                  <span>নিজের ভেরিফায়েড অ্যাকাউন্ট থেকে লাইভ বিড করুন</span>
                                </>
                              )}
                            </span>
                            {selectedWalletObj && (
                              <span className="text-[10px] font-mono font-bold text-emerald-300 tabular-nums">
                                Available: {selectedWalletObj.liveBalance}M
                              </span>
                            )}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                              <label className="text-[10px] font-bold text-slate-400 block mb-1">
                                বিড অ্যাকাউন্ট (টিম)
                              </label>
                              {isAdmin ? (
                                <select
                                  value={currentBidderChoice}
                                  onChange={(e) => {
                                    const teamVal = e.target.value;
                                    setSelectedBidderByAuction((prev) => ({
                                      ...prev,
                                      [auction.id]: teamVal,
                                    }));
                                  }}
                                  className="w-full rounded-xl border border-slate-700 bg-[#0e1628] px-3 py-2 text-xs font-bold text-white outline-none focus:border-emerald-400"
                                >
                                  {wallets.map((w) => {
                                    const isOwner =
                                      Boolean(auction.fromTeam) &&
                                      auction.fromTeam?.toLowerCase() ===
                                        w.team.toLowerCase();
                                    return (
                                      <option
                                        key={w.id}
                                        value={w.team}
                                        disabled={isOwner}
                                      >
                                        {w.team} (Bal: {w.liveBalance}M)
                                        {isOwner ? " — নিজের প্লেয়ার" : ""}
                                      </option>
                                    );
                                  })}
                                </select>
                              ) : (
                                <div className="flex items-center justify-between rounded-xl border border-emerald-500/40 bg-emerald-950/25 px-3 py-2 text-xs font-black text-white">
                                  <span className="truncate">{managerTeam}</span>
                                  <span className="text-[10px] font-mono text-emerald-300 shrink-0 ml-2">
                                    ✓ Verified
                                  </span>
                                </div>
                              )}
                            </div>

                            <div>
                              <label className="text-[10px] font-bold text-slate-400 block mb-1">
                                বিড অ্যামাউন্ট (Min: {minNextBid}M)
                              </label>
                              <div className="flex gap-1.5">
                                <input
                                  type="number"
                                  min={minNextBid}
                                  max={selectedWalletObj?.liveBalance ?? undefined}
                                  value={currentInputVal}
                                  onChange={(e) =>
                                    setBidAmountByAuction((prev) => ({
                                      ...prev,
                                      [auction.id]: e.target.value,
                                    }))
                                  }
                                  className="w-full rounded-xl border border-slate-700 bg-[#0e1628] px-3 py-2 text-xs font-black text-emerald-300 outline-none focus:border-emerald-400 tabular-nums"
                                />
                                <button
                                  type="button"
                                  disabled={
                                    submittingId === auction.id ||
                                    isOverBalance ||
                                    isOwnPlayer
                                  }
                                  onClick={() => handlePlaceOrRequestBid(auction)}
                                  className="shrink-0 rounded-xl px-3.5 py-2 text-xs font-black text-slate-950 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed bg-emerald-500 hover:bg-emerald-400"
                                >
                                  {isAdmin ? "Add Bid" : "Place Bid"}
                                </button>
                              </div>
                            </div>
                          </div>

                          {isOwnPlayer && (
                            <div className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/70 px-3 py-1.5 text-[11px] font-semibold text-slate-300">
                              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                              <span>নিজের দলের প্লেয়ারের উপর নিজে বিড করা যাবে না।</span>
                            </div>
                          )}

                          {isOverBalance && selectedWalletObj && (
                            <div className="flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-950/35 px-3 py-1.5 text-[11px] font-semibold text-rose-200">
                              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                              <span>
                                পর্যাপ্ত ব্যালেন্স নেই! {selectedWalletObj.team}-এর লাইভ ব্যালেন্স{" "}
                                <strong>{selectedWalletObj.liveBalance}M</strong>, এর বেশি বিড করা যাবে না।
                              </span>
                            </div>
                          )}

                          {/* Smart Financial Impact Preview */}
                          {!isOwnPlayer &&
                            !isOverBalance &&
                            selectedWalletObj &&
                            enteredNum >= minNextBid && (
                              <div
                                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-[11px] tabular-nums ${
                                  isHighSpendWarning
                                    ? "border-amber-500/40 bg-amber-950/25 text-amber-200"
                                    : "border-emerald-500/25 bg-emerald-950/15 text-slate-300"
                                }`}
                              >
                                <span>
                                  জিতলে ব্যালেন্স:{" "}
                                  <strong className="text-emerald-300">
                                    {selectedWalletObj.liveBalance}M →{" "}
                                    {projectedRemaining}M
                                  </strong>
                                  {isHighSpendWarning && (
                                    <span className="ml-1.5 text-amber-300 font-bold">
                                      (⚠️ ৮০%+ বাজেট)
                                    </span>
                                  )}
                                </span>
                                <span className="text-amber-300 font-bold">
                                  নতুন RC 150%: {Math.round(enteredNum * 1.5)}M
                                </span>
                              </div>
                            )}

                          {/* Quick Bid Chips */}
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[10px] font-bold text-slate-500 mr-1">
                                Quick Bid:
                              </span>
                              <button
                                type="button"
                                disabled={
                                  submittingId === auction.id ||
                                  isOwnPlayer ||
                                  (selectedWalletObj !== undefined &&
                                    minNextBid > selectedWalletObj.liveBalance)
                                }
                                onClick={() =>
                                  handlePlaceOrRequestBid(auction, minNextBid)
                                }
                                className="rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed border-sky-500/35 bg-sky-500/10 hover:bg-sky-500 hover:text-slate-950 text-sky-300"
                              >
                                Min ({minNextBid}M)
                              </button>
                              {[5, 10, 20, 50].map((inc) => {
                                const targetAmt =
                                  auction.bids.length === 0
                                    ? auction.basePrice + inc
                                    : auction.currentBid + inc;
                                const disabled =
                                  submittingId === auction.id ||
                                  isOwnPlayer ||
                                  (selectedWalletObj !== undefined &&
                                    targetAmt > selectedWalletObj.liveBalance);
                                return (
                                  <button
                                    key={inc}
                                    type="button"
                                    disabled={disabled}
                                    onClick={() =>
                                      handlePlaceOrRequestBid(auction, targetAmt)
                                    }
                                    className="rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500 hover:text-slate-950 text-emerald-300"
                                  >
                                    +{inc} ({targetAmt}M)
                                  </button>
                                );
                              })}
                            </div>
                            <span className="text-[10px] font-semibold text-slate-500">
                              ⏱️ Anti-Snipe: শেষ 10s-এ +10s
                            </span>
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {/* Official Bids Timeline */}
                  {auction.bids.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        অফিসিয়াল বিড হিস্ট্রি ({auction.bids.length})
                      </p>
                      <div className="max-h-28 overflow-y-auto space-y-1 pr-1">
                        {auction.bids.slice(0, 5).map((b, bIdx) => (
                          <div
                            key={b.id}
                            className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs ${
                              bIdx === 0
                                ? "bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 font-bold"
                                : "bg-slate-900/70 text-slate-400"
                            }`}
                          >
                            <span>{b.bidderTeam}</span>
                            <span className="font-mono font-extrabold tabular-nums">
                              {b.amount}M{" "}
                              <span className="text-[10px] text-amber-300/80">
                                (RC 150%: {Math.round(b.amount * 1.5)}M)
                              </span>
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Admin Footer Controls */}
                  {isAdmin && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            handleAdminAction("extend_time", auction.id, 30)
                          }
                          className="rounded-lg border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/30 px-2.5 py-1 text-[11px] font-bold text-sky-300 cursor-pointer"
                        >
                          +30s
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleAdminAction("extend_time", auction.id, 60)
                          }
                          className="rounded-lg border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/30 px-2.5 py-1 text-[11px] font-bold text-sky-300 cursor-pointer"
                        >
                          +1m
                        </button>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => copyAuctionSummary(auction)}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/25 px-2.5 py-1 text-[11px] font-bold text-emerald-300 cursor-pointer"
                        >
                          {copiedId === auction.id ? (
                            <>
                              <Check className="h-3 w-3" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              <span>Share</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleAdminAction("close_auction", auction.id)
                          }
                          className="rounded-lg bg-amber-500 hover:bg-amber-400 px-3 py-1 text-[11px] font-black text-slate-950 cursor-pointer"
                        >
                          Close &amp; Finalize
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleAdminAction("delete_auction", auction.id)
                          }
                          className="rounded-lg border border-rose-500/40 bg-rose-950/40 hover:bg-rose-900/60 p-1.5 text-rose-300 cursor-pointer"
                          title="Delete auction"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
      )}

      {/* LIVE WALLET LEDGER & TRANSFER HISTORY */}
      {transactions.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-black text-white flex items-center gap-2">
            <ArrowRightLeft className="h-5 w-5 text-emerald-400" />
            <span>লাইভ অ্যাকাউন্ট লেজার ও স্কোয়াড ট্রান্সফার ({transactions.length})</span>
          </h2>
          <div className="rounded-3xl border border-slate-800 bg-[#0b1322]/90 overflow-hidden shadow-xl">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 bg-[#080e1a] text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-3">Player</th>
                    <th className="py-3 px-3">Money &amp; Squad Flow</th>
                    <th className="py-3 px-3 text-right">Amount</th>
                    <th className="py-3 px-4 text-right">New RC / Loss</th>
                    {isAdmin && <th className="py-3 px-4 text-right">Undo</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-xs sm:text-sm">
                  {transactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-900/50">
                      <td className="py-3 px-4">
                        {tx.type === "self_release" ? (
                          <span className="rounded-full bg-sky-500/20 border border-sky-400/40 px-2.5 py-0.5 text-[10px] font-black text-sky-300">
                            SELF-RELEASE
                          </span>
                        ) : tx.type === "wallet_credit" ? (
                          <span className="rounded-full bg-teal-500/20 border border-teal-400/40 px-2.5 py-0.5 text-[10px] font-black text-teal-300">
                            WALLET +
                          </span>
                        ) : tx.type === "wallet_debit" ? (
                          <span className="rounded-full bg-rose-500/20 border border-rose-400/40 px-2.5 py-0.5 text-[10px] font-black text-rose-300">
                            WALLET -
                          </span>
                        ) : tx.type === "value_boost" ? (
                          <span className="rounded-full bg-purple-500/20 border border-purple-400/40 px-2.5 py-0.5 text-[10px] font-black text-purple-300">
                            +VALUE BOOST
                          </span>
                        ) : tx.type === "release_clause" ? (
                          <span className="rounded-full bg-amber-500/20 border border-amber-400/40 px-2.5 py-0.5 text-[10px] font-black text-amber-300">
                            RC 150%
                          </span>
                        ) : (
                          <span className="rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2.5 py-0.5 text-[10px] font-black text-emerald-300">
                            BID SOLD
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-bold text-white">
                        {tx.playerName}{" "}
                        <span className="text-[10px] text-slate-400">
                          ({tx.position})
                        </span>
                      </td>
                      <td className="py-3 px-3 text-xs">
                        {tx.type === "self_release" ? (
                          <span className="text-sky-300 font-semibold">
                            {tx.fromTeam} → Released (+{tx.amount}M)
                          </span>
                        ) : tx.type === "wallet_credit" ? (
                          <span className="text-emerald-300 font-semibold">
                            {tx.toTeam} (+{tx.amount}M Wallet Added)
                          </span>
                        ) : tx.type === "wallet_debit" ? (
                          <span className="text-rose-300 font-semibold">
                            {tx.fromTeam} (-{tx.amount}M Wallet Deducted)
                          </span>
                        ) : tx.type === "value_boost" ? (
                          <span className="text-purple-300 font-semibold">
                            {tx.fromTeam} (-{tx.amount}M) → দাম {(tx.originalPrice ?? 0) + tx.amount}M
                          </span>
                        ) : (
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-rose-300">
                              {tx.toTeam} (-{tx.amount}M, +Squad)
                            </span>
                            {tx.fromTeam && (
                              <>
                                <span className="text-slate-500">←</span>
                                <span className="font-bold text-emerald-300">
                                  {tx.fromTeam} (+{tx.amount}M, -Squad)
                                </span>
                              </>
                            )}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-black text-white tabular-nums">
                        {tx.amount}M
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                        {tx.type === "self_release" ? (
                          <span className="text-rose-300 font-bold">
                            Loss: {tx.lossAmount ?? 0}M
                          </span>
                        ) : tx.type === "wallet_credit" || tx.type === "wallet_debit" ? (
                          <span className="text-slate-400 font-semibold">
                            {tx.note || "Admin Adjustment"}
                          </span>
                        ) : (
                          <span className="text-amber-300 font-bold">
                            RC 150%: {tx.newReleaseClause ?? Math.round(tx.amount * 1.5)}M
                          </span>
                        )}
                      </td>
                      {isAdmin && (
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              handleAdminAction("undo_transaction", tx.id)
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 hover:bg-rose-950/60 hover:border-rose-500/40 px-2 py-1 text-[10px] font-bold text-slate-300 hover:text-rose-300 cursor-pointer"
                            title="Undo transfer & restore balances"
                          >
                            <RotateCcw className="h-3 w-3" />
                            <span>Undo</span>
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* COMPLETED / SOLD AUCTIONS HISTORY */}
      {completedAuctions.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-black text-white flex items-center gap-2">
              <Trophy className="h-5 w-5 text-emerald-400" />
              <span>সম্পন্ন বিডিং হিস্ট্রি ({completedAuctions.length})</span>
            </h2>
            {isAdmin && (
              <button
                type="button"
                onClick={() => handleAdminAction("clear_completed")}
                className="rounded-xl border border-rose-500/40 bg-rose-950/40 hover:bg-rose-900/60 px-3 py-1.5 text-xs font-bold text-rose-300 cursor-pointer"
              >
                হিস্ট্রি মুছুন
              </button>
            )}
          </div>

          <div className="rounded-3xl border border-slate-800 bg-[#0b1322]/90 overflow-hidden shadow-xl">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 bg-[#080e1a] text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                    <th className="py-3 px-4">Player</th>
                    <th className="py-3 px-3">Pos</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3">Winner Team</th>
                    <th className="py-3 px-3 text-right">Sold Budget</th>
                    <th className="py-3 px-4 text-right text-amber-300">
                      RC Trigger (150%)
                    </th>
                    <th className="py-3 px-4 text-right text-sky-300">
                      Self-Release (20M)
                    </th>
                    {isAdmin && <th className="py-3 px-4 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-xs sm:text-sm">
                  {completedAuctions.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-900/50">
                      <td className="py-3 px-4 font-bold text-white">
                        {a.playerName}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`rounded border px-2 py-0.5 text-[10px] font-black ${POS_BADGE[a.position]}`}
                        >
                          {a.position}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        {a.status === "sold" ? (
                          <span className="rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2.5 py-0.5 text-[10px] font-black text-emerald-300">
                            SOLD
                          </span>
                        ) : (
                          <span className="rounded-full bg-slate-800 border border-slate-700 px-2.5 py-0.5 text-[10px] font-bold text-slate-400">
                            UNSOLD
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-bold text-sky-300">
                        {a.highestBidder || "—"}
                      </td>
                      <td className="py-3 px-3 text-right font-black text-emerald-300 tabular-nums">
                        {a.status === "sold" ? a.currentBid : a.basePrice}M
                      </td>
                      <td className="py-3 px-4 text-right font-black text-amber-300 tabular-nums">
                        {a.releaseClause}M
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-sky-300 tabular-nums">
                        +{a.selfReleaseRefund ?? calcSelfReleaseRefund(a.status === "sold" ? a.currentBid : a.basePrice)}M
                      </td>
                      {isAdmin && (
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              handleAdminAction("delete_auction", a.id)
                            }
                            className="rounded-lg border border-rose-500/30 bg-rose-950/30 hover:bg-rose-900/50 p-1.5 text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      <AdminAuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        onSuccess={() => {
          setIsAdmin(true);
          window.location.reload();
        }}
      />
    </div>
  );
}

export default function BiddingPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center p-16 text-slate-300 text-sm">
          <Loader2 className="h-5 w-5 animate-spin mr-2 text-amber-400" />
          Loading Bidding Room...
        </div>
      }
    >
      <BiddingRoomContent />
    </Suspense>
  );
}
