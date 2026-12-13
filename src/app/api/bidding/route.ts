import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { getAuthenticatedManagerTeam } from "@/lib/manager-auth";
import { getPersistentStore, savePersistentStore } from "@/lib/persistent-store";
import { fetchBlundersligaSheetSquads } from "@/lib/sheet-squads";
import {
  applyTransactionsToSheetSquads,
  calcReleaseClause150,
  calcSelfReleaseRefund,
  ManagerWalletAccount,
  MIN_SQUAD_PLAYERS,
  normKey,
} from "@/lib/transfer-engine";
import { BiddingAuctionItem, WalletTransaction } from "@/lib/types";

export const dynamic = "force-dynamic";

function getWallet(
  wallets: ManagerWalletAccount[],
  teamName: string | null | undefined
): ManagerWalletAccount | undefined {
  if (!teamName) return undefined;
  const k = normKey(teamName);
  return wallets.find((w) => normKey(w.team) === k);
}

function settleExpiredAuctions(
  auctions: BiddingAuctionItem[],
  transactions: WalletTransaction[]
): {
  settled: BiddingAuctionItem[];
  nextTransactions: WalletTransaction[];
  changed: boolean;
} {
  const now = Date.now();
  let changed = false;
  const nextTransactions = [...transactions];

  const settled = auctions.map((item) => {
    if (item.status !== "active") return item;
    const endMs = new Date(item.endsAt).getTime();
    if (!Number.isFinite(endMs) || now < endMs) return item;

    changed = true;
    const hasWinner = Boolean(item.highestBidder && item.bids.length > 0);
    const finalPrice = hasWinner ? item.currentBid : item.basePrice;
    const rc = calcReleaseClause150(finalPrice);
    const selfRef = calcSelfReleaseRefund(finalPrice);

    // When timer ends with bids, move to "awaiting_approval" so Admin confirms the LAST BID from /admin Dashboard!
    // Wallet deduction & squad transfer ONLY happen once Admin clicks Approve Last Bid.
    return {
      ...item,
      status: (hasWinner ? "awaiting_approval" : "unsold") as
        | "awaiting_approval"
        | "unsold",
      releaseClause: rc,
      selfReleaseRefund: selfRef,
      closedAt: hasWinner ? null : new Date(endMs).toISOString(),
    };
  });

  return { settled, nextTransactions, changed };
}

export async function GET() {
  try {
    const [store, sheetData] = await Promise.all([
      getPersistentStore(),
      fetchBlundersligaSheetSquads(false).catch(() => null),
    ]);

    const { settled, nextTransactions, changed } = settleExpiredAuctions(
      store.biddingAuctions ?? [],
      store.walletTransactions ?? []
    );
    if (changed) {
      await savePersistentStore({
        biddingAuctions: settled,
        walletTransactions: nextTransactions,
      });
    }

    const synced = sheetData
      ? applyTransactionsToSheetSquads(sheetData, nextTransactions)
      : { teams: [], allPlayers: [], wallets: [] };

    return NextResponse.json({
      serverTime: new Date().toISOString(),
      minSquadPlayers: MIN_SQUAD_PLAYERS,
      auctions: settled,
      wallets: synced.wallets,
      transactions: nextTransactions,
      teams: synced.teams,
      allPlayers: synced.allPlayers,
      sheetUrl: sheetData?.sheetUrl ?? null,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load bidding state.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const action = body.action as
      | "manager_bid"
      | "request_bid"
      | "approve_bid_request"
      | "reject_bid_request"
      | "approve_last_bid"
      | "reject_auction"
      | "start_auction"
      | "place_bid"
      | "extend_time"
      | "close_auction"
      | "trigger_release_clause"
      | "self_release_player"
      | "boost_player_value"
      | "adjust_wallet"
      | "undo_transaction"
      | "delete_auction"
      | "clear_completed"
      | "sync_backup";

    const [store, sheetData] = await Promise.all([
      getPersistentStore(),
      fetchBlundersligaSheetSquads(false).catch(() => null),
    ]);

    const { settled, nextTransactions } = settleExpiredAuctions(
      store.biddingAuctions ?? [],
      store.walletTransactions ?? []
    );
    let auctions = [...settled];
    let transactions = [...nextTransactions];

    const rebuildLive = () =>
      sheetData
        ? applyTransactionsToSheetSquads(sheetData, transactions)
        : { teams: [], allPlayers: [], wallets: [] };

    let synced = rebuildLive();

    // 0a. Authenticated Manager Live Bid — manager bids strictly from their own logged-in account!
    // Updates the live highest/last bid (so everyone sees it live), while Admin approves & finalizes from /admin Dashboard.
    if (action === "manager_bid") {
      const authenticatedTeam = await getAuthenticatedManagerTeam();
      if (!authenticatedTeam) {
        return NextResponse.json(
          { error: "বিড করার আগে আপনার দলের নিজস্ব অ্যাকাউন্টে লগইন করুন!" },
          { status: 401 }
        );
      }

      const auctionId = String(body.auctionId ?? "").trim();
      const amountNum = Number(body.amount);

      if (!auctionId) {
        return NextResponse.json({ error: "অকশন আইডি পাওয়া যায়নি।" }, { status: 400 });
      }
      if (!Number.isInteger(amountNum) || amountNum <= 0) {
        return NextResponse.json(
          { error: "বিডের পরিমাণ অবশ্যই ০-এর বেশি পূর্ণসংখ্যা হতে হবে।" },
          { status: 400 }
        );
      }

      const idx = auctions.findIndex((a) => a.id === auctionId);
      if (idx === -1) {
        return NextResponse.json({ error: "অকশনটি পাওয়া যায়নি।" }, { status: 404 });
      }

      const target = auctions[idx];
      if (target.status !== "active" || Date.now() >= new Date(target.endsAt).getTime()) {
        return NextResponse.json(
          { error: "এই প্লেয়ারের বিডিং সময় শেষ হয়ে গেছে!" },
          { status: 409 }
        );
      }

      if (target.fromTeam && normKey(target.fromTeam) === normKey(authenticatedTeam)) {
        return NextResponse.json(
          { error: "নিজের দলের প্লেয়ারের উপর নিজে বিড করা যাবে না।" },
          { status: 400 }
        );
      }

      const minRequired =
        target.bids.length === 0 ? target.basePrice : target.currentBid + 1;
      if (amountNum < minRequired) {
        return NextResponse.json(
          { error: `বিড কমপক্ষে ${minRequired}M হতে হবে।` },
          { status: 400 }
        );
      }

      const teamWallet = getWallet(synced.wallets, authenticatedTeam);
      if (teamWallet && amountNum > teamWallet.liveBalance) {
        return NextResponse.json(
          {
            error: `পর্যাপ্ত ব্যালেন্স নেই! ${teamWallet.team}-এর অ্যাকাউন্ট ব্যালেন্স ${teamWallet.liveBalance}M, এর বেশি বিড করা যাবে না।`,
          },
          { status: 400 }
        );
      }

      const now = Date.now();
      const endMs = new Date(target.endsAt).getTime();
      const nextEndsAt =
        endMs - now < 10_000 ? new Date(now + 10_000).toISOString() : target.endsAt;

      const newBid = {
        id: `bid_${now}_${Math.random().toString(36).slice(2, 6)}`,
        bidderTeam: authenticatedTeam,
        amount: amountNum,
        placedAt: new Date(now).toISOString(),
      };

      const updatedItem: BiddingAuctionItem = {
        ...target,
        currentBid: amountNum,
        highestBidder: authenticatedTeam,
        releaseClause: calcReleaseClause150(amountNum),
        selfReleaseRefund: calcSelfReleaseRefund(amountNum),
        endsAt: nextEndsAt,
        bids: [newBid, ...target.bids],
      };

      auctions[idx] = updatedItem;
      await savePersistentStore({
        biddingAuctions: auctions,
        walletTransactions: transactions,
      });

      return NextResponse.json({
        message: `${authenticatedTeam} সফলভাবে ${amountNum}M বিড করেছে! সময় শেষে অ্যাডমিন ড্যাশবোর্ড থেকে লাস্ট বিড কনফার্ম করবেন।`,
        auction: updatedItem,
        auctions,
        wallets: synced.wallets,
        teams: synced.teams,
        allPlayers: synced.allPlayers,
        transactions,
        serverTime: new Date().toISOString(),
      });
    }

    // 0. Public Player Bid Offer Request — strictly validates against live wallet balance!
    if (action === "request_bid") {
      const auctionId = String(body.auctionId ?? "").trim();
      const bidderTeam = String(body.bidderTeam ?? "").trim();
      const amountNum = Number(body.amount);

      if (!auctionId || !bidderTeam) {
        return NextResponse.json(
          { error: "আগে আপনার বিড অ্যাকাউন্ট (টিম) সিলেক্ট করুন।" },
          { status: 400 }
        );
      }

      if (!Number.isInteger(amountNum) || amountNum <= 0) {
        return NextResponse.json(
          { error: "বিডের পরিমাণ অবশ্যই ০-এর বেশি পূর্ণসংখ্যা হতে হবে।" },
          { status: 400 }
        );
      }

      const idx = auctions.findIndex((a) => a.id === auctionId);
      if (idx === -1) {
        return NextResponse.json({ error: "অকশনটি পাওয়া যায়নি।" }, { status: 404 });
      }

      const target = auctions[idx];
      if (target.status !== "active" || Date.now() >= new Date(target.endsAt).getTime()) {
        return NextResponse.json(
          { error: "এই প্লেয়ারের বিডিং সময় শেষ হয়ে গেছে!" },
          { status: 409 }
        );
      }

      if (target.fromTeam && normKey(target.fromTeam) === normKey(bidderTeam)) {
        return NextResponse.json(
          { error: "নিজের দলের প্লেয়ারের উপর নিজে বিড করা যাবে না।" },
          { status: 400 }
        );
      }

      const minRequired =
        target.bids.length === 0 ? target.basePrice : target.currentBid + 1;
      if (amountNum < minRequired) {
        return NextResponse.json(
          { error: `বিড অফার কমপক্ষে ${minRequired}M হতে হবে।` },
          { status: 400 }
        );
      }

      const teamWallet = getWallet(synced.wallets, bidderTeam);
      if (teamWallet && amountNum > teamWallet.liveBalance) {
        return NextResponse.json(
          {
            error: `পর্যাপ্ত ব্যালেন্স নেই! ${teamWallet.team}-এর অ্যাকাউন্ট ব্যালেন্স ${teamWallet.liveBalance}M, কিন্তু আপনি ${amountNum}M বিড করতে চাইছেন।`,
          },
          { status: 400 }
        );
      }

      const existingPending = Array.isArray(target.pendingOffers)
        ? target.pendingOffers
        : [];
      const isDup = existingPending.some(
        (o) =>
          normKey(o.bidderTeam) === normKey(bidderTeam) &&
          o.amount === amountNum
      );
      if (isDup) {
        return NextResponse.json(
          {
            error: `${bidderTeam} ইতিমধ্যে ${amountNum}M বিড অফার পাঠিয়েছে — অ্যাডমিন অ্যাপ্রুভালের জন্য অপেক্ষা করুন।`,
          },
          { status: 409 }
        );
      }

      const now = Date.now();
      const newOffer = {
        id: `req_${now}_${Math.random().toString(36).slice(2, 6)}`,
        bidderTeam,
        amount: amountNum,
        requestedAt: new Date(now).toISOString(),
      };

      auctions[idx] = {
        ...target,
        pendingOffers: [newOffer, ...existingPending].slice(0, 25),
      };
      await savePersistentStore({
        biddingAuctions: auctions,
        walletTransactions: transactions,
      });

      return NextResponse.json({
        message: `${bidderTeam} অ্যাকাউন্ট থেকে ${amountNum}M বিড অফার পাঠানো হয়েছে! অ্যাডমিন অ্যাপ্রুভ করলে অফিসিয়াল বিড হবে।`,
        auctions,
        wallets: synced.wallets,
        teams: synced.teams,
        allPlayers: synced.allPlayers,
        transactions,
        serverTime: new Date().toISOString(),
      });
    }

    // All official value changes, approvals, transfers, and finalization require Admin auth
    const isAdmin = await isAdminAuthenticated();
    if (!isAdmin) {
      return NextResponse.json(
        { error: "শুধুমাত্র অ্যাডমিন বিড অ্যাপ্রুভ, আপডেট বা ফাইনাল করতে পারবেন।" },
        { status: 403 }
      );
    }

    // 1a. Admin Approves Pending Player Bid Offer
    if (action === "approve_bid_request") {
      const auctionId = String(body.auctionId ?? "").trim();
      const offerId = String(body.offerId ?? "").trim();
      const idx = auctions.findIndex((a) => a.id === auctionId);
      if (idx === -1) {
        return NextResponse.json({ error: "অকশনটি পাওয়া যায়নি।" }, { status: 404 });
      }
      const target = auctions[idx];
      if (target.status !== "active") {
        return NextResponse.json(
          { error: "এই অকশনটি ইতিমধ্যে শেষ হয়ে গেছে।" },
          { status: 409 }
        );
      }
      const pending = target.pendingOffers ?? [];
      const offer = pending.find((o) => o.id === offerId);
      if (!offer) {
        return NextResponse.json({ error: "বিড অফারটি পাওয়া যায়নি।" }, { status: 404 });
      }

      if (target.fromTeam && normKey(target.fromTeam) === normKey(offer.bidderTeam)) {
        return NextResponse.json(
          { error: "নিজের দলের প্লেয়ারের উপর নিজে বিড করা যাবে না।" },
          { status: 400 }
        );
      }

      const teamWallet = getWallet(synced.wallets, offer.bidderTeam);
      if (teamWallet && offer.amount > teamWallet.liveBalance) {
        return NextResponse.json(
          {
            error: `${teamWallet.team}-এর বর্তমান ব্যালেন্স (${teamWallet.liveBalance}M) এই অফারের (${offer.amount}M) চেয়ে কম!`,
          },
          { status: 400 }
        );
      }

      const now = Date.now();
      const endMs = new Date(target.endsAt).getTime();
      const nextEndsAt =
        endMs - now < 10_000 ? new Date(now + 10_000).toISOString() : target.endsAt;

      const officialBid = {
        id: `bid_${now}_${Math.random().toString(36).slice(2, 6)}`,
        bidderTeam: offer.bidderTeam,
        amount: offer.amount,
        placedAt: new Date(now).toISOString(),
      };

      const remainingPending = pending.filter(
        (o) => o.id !== offerId && o.amount > offer.amount
      );

      const updatedItem: BiddingAuctionItem = {
        ...target,
        currentBid: offer.amount,
        highestBidder: offer.bidderTeam,
        releaseClause: calcReleaseClause150(offer.amount),
        selfReleaseRefund: calcSelfReleaseRefund(offer.amount),
        endsAt: nextEndsAt,
        bids: [officialBid, ...target.bids],
        pendingOffers: remainingPending,
      };
      auctions[idx] = updatedItem;
      await savePersistentStore({
        biddingAuctions: auctions,
        walletTransactions: transactions,
      });

      return NextResponse.json({
        message: `${offer.bidderTeam}-এর ${offer.amount}M বিড অ্যাপ্রুভ হয়েছে! (RC 150%: ${updatedItem.releaseClause}M)`,
        auction: updatedItem,
        auctions,
        wallets: synced.wallets,
        teams: synced.teams,
        allPlayers: synced.allPlayers,
        transactions,
        serverTime: new Date().toISOString(),
      });
    }

    // 1b. Admin Rejects Pending Player Bid Offer
    if (action === "reject_bid_request") {
      const auctionId = String(body.auctionId ?? "").trim();
      const offerId = String(body.offerId ?? "").trim();
      const idx = auctions.findIndex((a) => a.id === auctionId);
      if (idx === -1) {
        return NextResponse.json({ error: "অকশনটি পাওয়া যায়নি।" }, { status: 404 });
      }
      const target = auctions[idx];
      auctions[idx] = {
        ...target,
        pendingOffers: (target.pendingOffers ?? []).filter((o) => o.id !== offerId),
      };
      await savePersistentStore({
        biddingAuctions: auctions,
        walletTransactions: transactions,
      });
      return NextResponse.json({
        message: "বিড অফারটি বাতিল করা হয়েছে।",
        auctions,
        wallets: synced.wallets,
        teams: synced.teams,
        allPlayers: synced.allPlayers,
        transactions,
        serverTime: new Date().toISOString(),
      });
    }

    // 2. Admin Direct Bid Entry (enforces buyer live balance)
    if (action === "place_bid") {
      const auctionId = String(body.auctionId ?? "").trim();
      const bidderTeam = String(body.bidderTeam ?? "").trim();
      const amountNum = Number(body.amount);

      if (!auctionId || !bidderTeam) {
        return NextResponse.json(
          { error: "টিম সিলেক্ট করে বিড দিন।" },
          { status: 400 }
        );
      }

      if (!Number.isInteger(amountNum) || amountNum <= 0) {
        return NextResponse.json(
          { error: "বিডের পরিমাণ অবশ্যই ০-এর বেশি পূর্ণসংখ্যা হতে হবে।" },
          { status: 400 }
        );
      }

      const idx = auctions.findIndex((a) => a.id === auctionId);
      if (idx === -1) {
        return NextResponse.json({ error: "অকশনটি পাওয়া যায়নি।" }, { status: 404 });
      }

      const target = auctions[idx];
      if (target.status !== "active" || Date.now() >= new Date(target.endsAt).getTime()) {
        return NextResponse.json(
          { error: "এই প্লেয়ারের বিডিং সময় শেষ হয়ে গেছে!" },
          { status: 409 }
        );
      }

      if (target.fromTeam && normKey(target.fromTeam) === normKey(bidderTeam)) {
        return NextResponse.json(
          { error: "নিজের দলের প্লেয়ারের উপর নিজে বিড করা যাবে না।" },
          { status: 400 }
        );
      }

      const minRequired =
        target.bids.length === 0 ? target.basePrice : target.currentBid + 1;
      if (amountNum < minRequired) {
        return NextResponse.json(
          { error: `কমপক্ষে ${minRequired}M বাজেট দিয়ে বিড করতে হবে।` },
          { status: 400 }
        );
      }

      const teamWallet = getWallet(synced.wallets, bidderTeam);
      if (teamWallet && amountNum > teamWallet.liveBalance) {
        return NextResponse.json(
          {
            error: `পর্যাপ্ত ব্যালেন্স নেই! ${teamWallet.team}-এর বর্তমান ব্যালেন্স ${teamWallet.liveBalance}M।`,
          },
          { status: 400 }
        );
      }

      const now = Date.now();
      const endMs = new Date(target.endsAt).getTime();
      const nextEndsAt =
        endMs - now < 10_000 ? new Date(now + 10_000).toISOString() : target.endsAt;

      const newBid = {
        id: `bid_${now}_${Math.random().toString(36).slice(2, 6)}`,
        bidderTeam,
        amount: amountNum,
        placedAt: new Date(now).toISOString(),
      };

      const updatedItem: BiddingAuctionItem = {
        ...target,
        currentBid: amountNum,
        highestBidder: bidderTeam,
        releaseClause: calcReleaseClause150(amountNum),
        selfReleaseRefund: calcSelfReleaseRefund(amountNum),
        endsAt: nextEndsAt,
        bids: [newBid, ...target.bids],
      };

      auctions[idx] = updatedItem;
      await savePersistentStore({
        biddingAuctions: auctions,
        walletTransactions: transactions,
      });

      return NextResponse.json({
        message: `${bidderTeam}-এর ${amountNum}M বিড যোগ হয়েছে! (RC 150%: ${updatedItem.releaseClause}M)`,
        auction: updatedItem,
        auctions,
        wallets: synced.wallets,
        teams: synced.teams,
        allPlayers: synced.allPlayers,
        transactions,
        serverTime: new Date().toISOString(),
      });
    }

    // 3. Direct 150% Release Clause Buyout Transfer (Buyer -RC +Player, Seller +RC -Player)
    if (action === "trigger_release_clause") {
      const playerName = String(body.playerName ?? "").trim();
      const rawPos = String(body.position ?? "FWD").toUpperCase();
      const position = (
        ["GK", "DEF", "MID", "FWD"].includes(rawPos) ? rawPos : "FWD"
      ) as "GK" | "DEF" | "MID" | "FWD";
      const fromTeam = String(body.fromTeam ?? "").trim();
      const toTeam = String(body.toTeam ?? "").trim();
      const originalPrice = Math.max(1, Math.round(Number(body.originalPrice) || 20));
      const rcFee = calcReleaseClause150(originalPrice);

      if (!playerName || !fromTeam || !toTeam) {
        return NextResponse.json(
          { error: "প্লেয়ার, আগের মালিক এবং ক্রেতা দল সিলেক্ট করুন।" },
          { status: 400 }
        );
      }
      if (normKey(fromTeam) === normKey(toTeam)) {
        return NextResponse.json(
          { error: "নিজের দলের প্লেয়ারের উপর Release Clause ট্রিগার করা যাবে না।" },
          { status: 400 }
        );
      }

      const buyerWallet = getWallet(synced.wallets, toTeam);
      if (buyerWallet && rcFee > buyerWallet.liveBalance) {
        return NextResponse.json(
          {
            error: `পর্যাপ্ত ব্যালেন্স নেই! ${buyerWallet.team}-এর ব্যালেন্স ${buyerWallet.liveBalance}M, কিন্তু Release Clause (150%) = ${rcFee}M।`,
          },
          { status: 400 }
        );
      }

      const sellerWallet = getWallet(synced.wallets, fromTeam);
      if (sellerWallet && sellerWallet.playerCount <= MIN_SQUAD_PLAYERS) {
        return NextResponse.json(
          {
            error: `মিনিমাম ${MIN_SQUAD_PLAYERS} জন প্লেয়ার রুল: ${sellerWallet.team}-এর স্কোয়াডে বর্তমানে ${sellerWallet.playerCount} জন প্লেয়ার আছে (২৩-এর নিচে নামানো যাবে না)।`,
          },
          { status: 400 }
        );
      }

      const now = Date.now();
      const tx: WalletTransaction = {
        id: `tx_rc_${now}_${Math.random().toString(36).slice(2, 6)}`,
        type: "release_clause",
        playerName,
        position,
        fromTeam,
        toTeam,
        amount: rcFee,
        originalPrice,
        newReleaseClause: calcReleaseClause150(rcFee),
        createdAt: new Date(now).toISOString(),
      };

      transactions = [tx, ...transactions];
      synced = rebuildLive();
      await savePersistentStore({ walletTransactions: transactions });

      return NextResponse.json({
        message: `Release Clause (150%) সফল! ${toTeam} (-${rcFee}M, স্কোয়াডে যুক্ত) ← ${playerName} ← ${fromTeam} (+${rcFee}M, স্কোয়াড থেকে ফাঁকা)!`,
        auctions,
        wallets: synced.wallets,
        teams: synced.teams,
        allPlayers: synced.allPlayers,
        transactions,
        serverTime: new Date().toISOString(),
      });
    }

    // 4. Self-Release Player (Min 23 squad rule enforced! Owner +20% / Base 20M; player removed)
    if (action === "self_release_player") {
      const playerName = String(body.playerName ?? "").trim();
      const rawPos = String(body.position ?? "FWD").toUpperCase();
      const position = (
        ["GK", "DEF", "MID", "FWD"].includes(rawPos) ? rawPos : "FWD"
      ) as "GK" | "DEF" | "MID" | "FWD";
      const fromTeam = String(body.fromTeam ?? "").trim();
      const originalPrice = Math.max(1, Math.round(Number(body.originalPrice) || 20));
      const refund = calcSelfReleaseRefund(originalPrice);
      const loss = Math.max(0, originalPrice - refund);

      if (!playerName || !fromTeam) {
        return NextResponse.json(
          { error: "প্লেয়ার এবং দলের নাম সিলেক্ট করুন।" },
          { status: 400 }
        );
      }

      const ownerWallet = getWallet(synced.wallets, fromTeam);
      if (ownerWallet && ownerWallet.playerCount <= MIN_SQUAD_PLAYERS) {
        return NextResponse.json(
          {
            error: `মিনিমাম ${MIN_SQUAD_PLAYERS} জন প্লেয়ার রুল! ${ownerWallet.team}-এর স্কোয়াডে বর্তমানে ${ownerWallet.playerCount} জন প্লেয়ার আছে, তাই আর প্লেয়ার রিলিজ করা যাবে না।`,
          },
          { status: 400 }
        );
      }

      const now = Date.now();
      const tx: WalletTransaction = {
        id: `tx_rel_${now}_${Math.random().toString(36).slice(2, 6)}`,
        type: "self_release",
        playerName,
        position,
        fromTeam,
        toTeam: null,
        amount: refund,
        originalPrice,
        lossAmount: loss,
        createdAt: new Date(now).toISOString(),
      };

      transactions = [tx, ...transactions];
      synced = rebuildLive();
      await savePersistentStore({ walletTransactions: transactions });

      return NextResponse.json({
        message: `${fromTeam} থেকে ${playerName} (${originalPrice}M) রিলিজ হয়েছে → অ্যাকাউন্টে +${refund}M যোগ (Loss: ${loss}M) ও স্কোয়াড থেকে ফাঁকা হয়েছে!`,
        auctions,
        wallets: synced.wallets,
        teams: synced.teams,
        allPlayers: synced.allPlayers,
        transactions,
        serverTime: new Date().toISOString(),
      });
    }

    // 4b. Value Boost — Owner adds budget from their own balance to raise their player's price & 150% RC
    if (action === "boost_player_value") {
      const playerName = String(body.playerName ?? "").trim();
      const rawPos = String(body.position ?? "FWD").toUpperCase();
      const position = (
        ["GK", "DEF", "MID", "FWD"].includes(rawPos) ? rawPos : "FWD"
      ) as "GK" | "DEF" | "MID" | "FWD";
      const fromTeam = String(body.fromTeam ?? "").trim();
      const currentPrice = Math.max(0, Math.round(Number(body.originalPrice) || 0));
      const addAmount = Math.round(Number(body.addAmount) || 0);

      if (!playerName || !fromTeam) {
        return NextResponse.json(
          { error: "প্লেয়ার এবং দলের নাম সিলেক্ট করুন।" },
          { status: 400 }
        );
      }
      if (!Number.isInteger(addAmount) || addAmount <= 0) {
        return NextResponse.json(
          { error: "অ্যাড করার অ্যামাউন্ট ০-এর বেশি পূর্ণসংখ্যা হতে হবে।" },
          { status: 400 }
        );
      }

      const ownerWallet = getWallet(synced.wallets, fromTeam);
      if (ownerWallet && addAmount > ownerWallet.liveBalance) {
        return NextResponse.json(
          {
            error: `পর্যাপ্ত ব্যালেন্স নেই! ${ownerWallet.team}-এর ব্যালেন্স ${ownerWallet.liveBalance}M, কিন্তু আপনি ${addAmount}M যোগ করতে চাইছেন।`,
          },
          { status: 400 }
        );
      }

      const newPrice = currentPrice + addAmount;
      const newRC = calcReleaseClause150(newPrice);
      const now = Date.now();
      const tx: WalletTransaction = {
        id: `tx_boost_${now}_${Math.random().toString(36).slice(2, 6)}`,
        type: "value_boost",
        playerName,
        position,
        fromTeam,
        toTeam: fromTeam,
        amount: addAmount,
        originalPrice: currentPrice,
        newReleaseClause: newRC,
        createdAt: new Date(now).toISOString(),
      };

      transactions = [tx, ...transactions];
      synced = rebuildLive();
      await savePersistentStore({ walletTransactions: transactions });

      return NextResponse.json({
        message: `${fromTeam}-এর ${playerName}-এ +${addAmount}M ভ্যালু যোগ হয়েছে! নতুন দাম: ${newPrice}M | নতুন Release Clause (150%): ${newRC}M`,
        auctions,
        wallets: synced.wallets,
        teams: synced.teams,
        allPlayers: synced.allPlayers,
        transactions,
        serverTime: new Date().toISOString(),
      });
    }

    // 4c. Admin Wallet Adjustment (+ Add / - Deduct money in any team's wallet)
    if (action === "adjust_wallet") {
      const team = String(body.team ?? "").trim();
      const mode = body.mode === "debit" ? "debit" : "credit";
      const amount = Math.round(Number(body.amount) || 0);
      const note = String(body.note ?? "").trim().slice(0, 80);

      if (!team) {
        return NextResponse.json({ error: "দল সিলেক্ট করুন।" }, { status: 400 });
      }
      if (!Number.isInteger(amount) || amount <= 0) {
        return NextResponse.json(
          { error: "টাকার পরিমাণ ০-এর বেশি পূর্ণসংখ্যা হতে হবে।" },
          { status: 400 }
        );
      }

      const targetWallet = getWallet(synced.wallets, team);
      if (mode === "debit" && targetWallet && amount > targetWallet.liveBalance) {
        return NextResponse.json(
          {
            error: `${targetWallet.team}-এর বর্তমান ব্যালেন্স ${targetWallet.liveBalance}M — এর চেয়ে বেশি কমানো যাবে না।`,
          },
          { status: 400 }
        );
      }

      const now = Date.now();
      const tx: WalletTransaction = {
        id: `tx_wal_${now}_${Math.random().toString(36).slice(2, 6)}`,
        type: mode === "credit" ? "wallet_credit" : "wallet_debit",
        playerName: note || (mode === "credit" ? "Admin Wallet Credit" : "Admin Wallet Debit"),
        position: "MID",
        fromTeam: mode === "debit" ? team : null,
        toTeam: mode === "credit" ? team : null,
        amount,
        note: note || null,
        createdAt: new Date(now).toISOString(),
      };

      transactions = [tx, ...transactions];
      synced = rebuildLive();
      await savePersistentStore({ walletTransactions: transactions });

      const nextBal = getWallet(synced.wallets, team)?.liveBalance ?? 0;
      return NextResponse.json({
        message:
          mode === "credit"
            ? `${team}-এর ওয়ালেটে +${amount}M যোগ করা হয়েছে! নতুন ব্যালেন্স: ${nextBal}M`
            : `${team}-এর ওয়ালেট থেকে -${amount}M কমানো হয়েছে! নতুন ব্যালেন্স: ${nextBal}M`,
        auctions,
        wallets: synced.wallets,
        teams: synced.teams,
        allPlayers: synced.allPlayers,
        transactions,
        serverTime: new Date().toISOString(),
      });
    }

    // 5. Undo a Wallet Transaction (reverses both balance & squad move!)
    if (action === "undo_transaction") {
      const txId = String(body.transactionId ?? "");
      transactions = transactions.filter((t) => t.id !== txId);
      synced = rebuildLive();
      await savePersistentStore({ walletTransactions: transactions });
      return NextResponse.json({
        message: "ট্রানজ্যাকশন বাতিল করে ব্যালেন্স ও স্কোয়াড আগের অবস্থায় ফেরানো হয়েছে।",
        auctions,
        wallets: synced.wallets,
        teams: synced.teams,
        allPlayers: synced.allPlayers,
        transactions,
        serverTime: new Date().toISOString(),
      });
    }

    if (action === "sync_backup") {
      if (
        Array.isArray(body.auctions) &&
        body.auctions.length > 0 &&
        auctions.length === 0
      ) {
        const resSettle = settleExpiredAuctions(
          body.auctions,
          Array.isArray(body.transactions) ? body.transactions : transactions
        );
        transactions = resSettle.nextTransactions;
        synced = rebuildLive();
        await savePersistentStore({
          biddingAuctions: resSettle.settled,
          walletTransactions: transactions,
        });
        return NextResponse.json({
          auctions: resSettle.settled,
          wallets: synced.wallets,
          teams: synced.teams,
          allPlayers: synced.allPlayers,
          transactions,
          serverTime: new Date().toISOString(),
        });
      }
      return NextResponse.json({
        auctions,
        wallets: synced.wallets,
        teams: synced.teams,
        allPlayers: synced.allPlayers,
        transactions,
        serverTime: new Date().toISOString(),
      });
    }

    if (action === "start_auction") {
      const playerName = String(body.playerName ?? "").trim();
      const rawPos = String(body.position ?? "FWD").toUpperCase();
      const position = (
        ["GK", "DEF", "MID", "FWD"].includes(rawPos) ? rawPos : "FWD"
      ) as "GK" | "DEF" | "MID" | "FWD";
      const fromTeam = body.fromTeam ? String(body.fromTeam).trim() : null;
      const originalPrice =
        body.originalPrice !== null && body.originalPrice !== undefined
          ? Math.max(0, Math.round(Number(body.originalPrice) || 0))
          : null;
      const basePrice = Math.max(1, Math.round(Number(body.basePrice) || 20));
      const durationSeconds = Math.max(
        15,
        Math.min(86400 * 7, Math.round(Number(body.durationSeconds) || 120))
      );

      if (!playerName) {
        return NextResponse.json(
          { error: "প্লেয়ারের নাম দেওয়া আবশ্যক।" },
          { status: 400 }
        );
      }

      const now = Date.now();
      const newAuction: BiddingAuctionItem = {
        id: `auc_${now}_${Math.random().toString(36).slice(2, 6)}`,
        playerName,
        position,
        fromTeam,
        originalPrice,
        basePrice,
        currentBid: basePrice,
        highestBidder: null,
        releaseClause: calcReleaseClause150(basePrice),
        selfReleaseRefund: calcSelfReleaseRefund(basePrice),
        durationSeconds,
        startedAt: new Date(now).toISOString(),
        endsAt: new Date(now + durationSeconds * 1000).toISOString(),
        status: "active",
        bids: [],
        pendingOffers: [],
        closedAt: null,
        settledTransactionId: null,
      };

      auctions = [newAuction, ...auctions];
      await savePersistentStore({
        biddingAuctions: auctions,
        walletTransactions: transactions,
      });

      return NextResponse.json({
        message: `${playerName} (${position}) এর বিডিং শুরু হয়েছে! সময়: ${durationSeconds} সেকেন্ড।`,
        auction: newAuction,
        auctions,
        wallets: synced.wallets,
        teams: synced.teams,
        allPlayers: synced.allPlayers,
        transactions,
        serverTime: new Date().toISOString(),
      });
    }

    if (action === "extend_time") {
      const auctionId = String(body.auctionId ?? "");
      const extraSeconds = Math.max(
        10,
        Math.min(3600, Math.round(Number(body.extraSeconds) || 30))
      );
      const idx = auctions.findIndex((a) => a.id === auctionId);
      if (idx === -1) {
        return NextResponse.json({ error: "অকশন পাওয়া যায়নি।" }, { status: 404 });
      }
      const target = auctions[idx];
      const baseMs = Math.max(Date.now(), new Date(target.endsAt).getTime());
      auctions[idx] = {
        ...target,
        status: "active",
        endsAt: new Date(baseMs + extraSeconds * 1000).toISOString(),
        closedAt: null,
      };
      await savePersistentStore({ biddingAuctions: auctions });
      return NextResponse.json({
        message: `সময় আরও +${extraSeconds} সেকেন্ড বাড়ানো হয়েছে!`,
        auctions,
        wallets: synced.wallets,
        teams: synced.teams,
        allPlayers: synced.allPlayers,
        transactions,
        serverTime: new Date().toISOString(),
      });
    }

    // Admin Rejects / Cancels an Awaiting-Approval or Active Auction (no money or squad moved)
    if (action === "reject_auction") {
      const auctionId = String(body.auctionId ?? "");
      const idx = auctions.findIndex((a) => a.id === auctionId);
      if (idx === -1) {
        return NextResponse.json({ error: "অকশনটি পাওয়া যায়নি।" }, { status: 404 });
      }
      auctions[idx] = {
        ...auctions[idx],
        status: "unsold",
        closedAt: new Date().toISOString(),
      };
      await savePersistentStore({ biddingAuctions: auctions });
      return NextResponse.json({
        message: `${auctions[idx].playerName}-এর বিড বাতিল (Unsold) করা হয়েছে।`,
        auctions,
        wallets: synced.wallets,
        teams: synced.teams,
        allPlayers: synced.allPlayers,
        transactions,
        serverTime: new Date().toISOString(),
      });
    }

    // Finalize / Approve Last Bid -> Automatically Debits Buyer (-finalPrice, +Player) & Credits Seller (+finalPrice, -Player)!
    if (action === "close_auction" || action === "approve_last_bid") {
      const auctionId = String(body.auctionId ?? "");
      const idx = auctions.findIndex((a) => a.id === auctionId);
      if (idx === -1) {
        return NextResponse.json({ error: "অকশনটি পাওয়া যায়নি।" }, { status: 404 });
      }
      const target = auctions[idx];
      const hasWinner = Boolean(target.highestBidder && target.bids.length > 0);
      const finalPrice = hasWinner ? target.currentBid : target.basePrice;
      const rc = calcReleaseClause150(finalPrice);
      const selfRef = calcSelfReleaseRefund(finalPrice);

      let txId = target.settledTransactionId ?? null;
      let transferNote = "";

      if (hasWinner && target.highestBidder && !txId) {
        const buyerWallet = getWallet(synced.wallets, target.highestBidder);
        if (buyerWallet && finalPrice > buyerWallet.liveBalance) {
          return NextResponse.json(
            {
              error: `ফাইনাল করা যায়নি: ${buyerWallet.team}-এর ব্যালেন্স (${buyerWallet.liveBalance}M) উইনিং বিডের (${finalPrice}M) চেয়ে কম!`,
            },
            { status: 400 }
          );
        }

        if (target.fromTeam && normKey(target.fromTeam) !== normKey(target.highestBidder)) {
          const sellerWallet = getWallet(synced.wallets, target.fromTeam);
          if (sellerWallet && sellerWallet.playerCount <= MIN_SQUAD_PLAYERS) {
            return NextResponse.json(
              {
                error: `মিনিমাম ${MIN_SQUAD_PLAYERS} জন প্লেয়ার রুল: ${sellerWallet.team}-এর স্কোয়াডে বর্তমানে ${sellerWallet.playerCount} জন প্লেয়ার আছে (২৩-এর নিচে নামানো যাবে না)।`,
              },
              { status: 400 }
            );
          }
        }

        const now = Date.now();
        txId = `tx_${now}_${Math.random().toString(36).slice(2, 6)}`;
        const tx: WalletTransaction = {
          id: txId,
          type: "auction_sold",
          playerName: target.playerName,
          position: target.position,
          fromTeam: target.fromTeam || null,
          toTeam: target.highestBidder,
          amount: finalPrice,
          originalPrice: target.originalPrice ?? target.basePrice,
          newReleaseClause: rc,
          auctionId: target.id,
          createdAt: new Date(now).toISOString(),
        };
        transactions = [tx, ...transactions];
        synced = rebuildLive();

        transferNote = target.fromTeam
          ? ` (${target.highestBidder} -${finalPrice}M ও স্কোয়াডে যুক্ত → ${target.fromTeam} +${finalPrice}M ও স্কোয়াড থেকে ফাঁকা)`
          : ` (${target.highestBidder} -${finalPrice}M ও স্কোয়াডে যুক্ত)`;
      }

      auctions[idx] = {
        ...target,
        status: hasWinner ? "sold" : "unsold",
        releaseClause: rc,
        selfReleaseRefund: selfRef,
        closedAt: new Date().toISOString(),
        settledTransactionId: txId,
      };
      await savePersistentStore({
        biddingAuctions: auctions,
        walletTransactions: transactions,
      });

      return NextResponse.json({
        message: hasWinner
          ? `${target.playerName} ফাইনাল হয়েছে ${target.highestBidder}-এর নামে${transferNote}! RC 150%: ${rc}M`
          : `${target.playerName} আনসোল্ড হিসেবে বন্ধ করা হয়েছে।`,
        auctions,
        wallets: synced.wallets,
        teams: synced.teams,
        allPlayers: synced.allPlayers,
        transactions,
        serverTime: new Date().toISOString(),
      });
    }

    if (action === "delete_auction") {
      const auctionId = String(body.auctionId ?? "");
      auctions = auctions.filter((a) => a.id !== auctionId);
      await savePersistentStore({ biddingAuctions: auctions });
      return NextResponse.json({
        message: "অকশনটি মুছে ফেলা হয়েছে।",
        auctions,
        wallets: synced.wallets,
        teams: synced.teams,
        allPlayers: synced.allPlayers,
        transactions,
        serverTime: new Date().toISOString(),
      });
    }

    if (action === "clear_completed") {
      auctions = auctions.filter((a) => a.status === "active");
      await savePersistentStore({ biddingAuctions: auctions });
      return NextResponse.json({
        message: "সম্পন্ন হওয়া অকশন হিস্ট্রি মুছে ফেলা হয়েছে।",
        auctions,
        wallets: synced.wallets,
        teams: synced.teams,
        allPlayers: synced.allPlayers,
        transactions,
        serverTime: new Date().toISOString(),
      });
    }

    return NextResponse.json({ error: "অজানা অ্যাকশন।" }, { status: 400 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Bidding action failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
