import type {
  SheetPosition,
  SheetSquadPlayer,
  SheetSquadsPayload,
  SheetTeamSquad,
} from "./sheet-squads.ts";
import type { WalletTransaction } from "./types.ts";

export const MIN_SQUAD_PLAYERS = 23;

export interface ManagerWalletAccount {
  id: string;
  team: string;
  sheetBalance: number;
  liveBalance: number;
  delta: number;
  totalSpent: number;
  playerCount: number;
  meetsMinSquad: boolean;
  totalCredits: number;
  totalDebits: number;
}

export function calcSelfReleaseRefund(price: number): number {
  if (price <= 0) return 0;
  return Math.min(price, 20);
}

export function calcReleaseClause150(price: number): number {
  return Math.round(Math.max(0, price) * 1.5);
}

export function normKey(name: string | null | undefined): string {
  return (name ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Applies all settled WalletTransactions chronologically on top of the Google Sheet squads:
 * - Auction Sold / 150% Release Clause Buyout:
 *   * Buyer balance -= amount; Player ADDED to Buyer's squad at new price (new 150% RC & 20%/20M Self-Release).
 *   * Previous Owner balance += amount; Player REMOVED from Previous Owner's squad.
 * - Self-Release:
 *   * Owner balance += max(20, 20% of price); Player REMOVED from Owner's squad.
 */
export function applyTransactionsToSheetSquads(
  basePayload: SheetSquadsPayload,
  transactions: WalletTransaction[]
): {
  teams: SheetTeamSquad[];
  allPlayers: SheetSquadPlayer[];
  wallets: ManagerWalletAccount[];
} {
  // Deep clone teams and players
  const teamsMap = new Map<string, SheetTeamSquad>();
  const walletsMap = new Map<string, ManagerWalletAccount>();

  for (const t of basePayload.teams) {
    const key = normKey(t.team);
    teamsMap.set(key, {
      ...t,
      players: t.players.map((p) => ({ ...p })),
      countsByPosition: { ...t.countsByPosition },
    });
    walletsMap.set(key, {
      id: t.id,
      team: t.team,
      sheetBalance: t.balance,
      liveBalance: t.balance,
      delta: 0,
      totalSpent: t.totalSpent,
      playerCount: t.players.length,
      meetsMinSquad: t.players.length >= MIN_SQUAD_PLAYERS,
      totalCredits: 0,
      totalDebits: 0,
    });
  }

  // Apply transactions in chronological order (oldest -> newest)
  const chronological = [...transactions].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );

  for (const tx of chronological) {
    const playerNorm = normKey(tx.playerName);

    if (tx.type === "auction_sold" || tx.type === "release_clause") {
      // 1. Remove from previous owner's squad and credit seller's wallet (+amount)
      if (tx.fromTeam && normKey(tx.fromTeam) !== normKey(tx.toTeam)) {
        const sKey = normKey(tx.fromTeam);
        const sellerTeam = teamsMap.get(sKey);
        const sellerWallet = walletsMap.get(sKey);
        if (sellerTeam) {
          const removeIdx = sellerTeam.players.findIndex(
            (p) => normKey(p.name) === playerNorm
          );
          if (removeIdx !== -1) {
            sellerTeam.players.splice(removeIdx, 1);
          }
          sellerTeam.balance += tx.amount;
        }
        if (sellerWallet) {
          sellerWallet.liveBalance += tx.amount;
          sellerWallet.delta += tx.amount;
          sellerWallet.totalCredits += tx.amount;
        }
      }

      // 2. Add to buyer's squad and debit buyer's wallet (-amount)
      if (tx.toTeam) {
        const bKey = normKey(tx.toTeam);
        const buyerTeam = teamsMap.get(bKey);
        const buyerWallet = walletsMap.get(bKey);
        const newPrice = tx.amount;
        const newRC = calcReleaseClause150(newPrice);
        const newRefund = calcSelfReleaseRefund(newPrice);

        if (buyerTeam) {
          // Avoid duplicates if player somehow already listed
          const existingIdx = buyerTeam.players.findIndex(
            (p) => normKey(p.name) === playerNorm
          );
          const transferredPlayer: SheetSquadPlayer = {
            id: `${buyerTeam.id}-tx-${tx.id}`,
            name: tx.playerName,
            position: tx.position as SheetPosition,
            price: newPrice,
            releaseClause: newRC,
            selfReleaseRefund: newRefund,
            selfReleaseLoss: Math.max(0, newPrice - newRefund),
            team: buyerTeam.team,
            isLoan: false,
          };
          if (existingIdx !== -1) {
            buyerTeam.players[existingIdx] = transferredPlayer;
          } else {
            buyerTeam.players.unshift(transferredPlayer);
          }
          buyerTeam.balance -= newPrice;
          buyerTeam.totalSpent += newPrice;
        }
        if (buyerWallet) {
          buyerWallet.liveBalance -= newPrice;
          buyerWallet.delta -= newPrice;
          buyerWallet.totalDebits += newPrice;
          buyerWallet.totalSpent += newPrice;
        }
      }
    } else if (tx.type === "self_release") {
      // Remove player from owner's squad & credit refund (+amount)
      if (tx.fromTeam) {
        const oKey = normKey(tx.fromTeam);
        const ownerTeam = teamsMap.get(oKey);
        const ownerWallet = walletsMap.get(oKey);
        if (ownerTeam) {
          const removeIdx = ownerTeam.players.findIndex(
            (p) => normKey(p.name) === playerNorm
          );
          if (removeIdx !== -1) {
            ownerTeam.players.splice(removeIdx, 1);
          }
          ownerTeam.balance += tx.amount;
        }
        if (ownerWallet) {
          ownerWallet.liveBalance += tx.amount;
          ownerWallet.delta += tx.amount;
          ownerWallet.totalCredits += tx.amount;
        }
      }
    } else if (tx.type === "value_boost") {
      // Owner adds budget from their own balance to increase their player's value & 150% Release Clause
      if (tx.fromTeam) {
        const oKey = normKey(tx.fromTeam);
        const ownerTeam = teamsMap.get(oKey);
        const ownerWallet = walletsMap.get(oKey);
        if (ownerTeam) {
          const pIdx = ownerTeam.players.findIndex(
            (p) => normKey(p.name) === playerNorm
          );
          if (pIdx !== -1) {
            const nextPrice = ownerTeam.players[pIdx].price + tx.amount;
            const nextRC = calcReleaseClause150(nextPrice);
            const nextRefund = calcSelfReleaseRefund(nextPrice);
            ownerTeam.players[pIdx] = {
              ...ownerTeam.players[pIdx],
              price: nextPrice,
              releaseClause: nextRC,
              selfReleaseRefund: nextRefund,
              selfReleaseLoss: Math.max(0, nextPrice - nextRefund),
            };
          }
          ownerTeam.balance -= tx.amount;
          ownerTeam.totalSpent += tx.amount;
        }
        if (ownerWallet) {
          ownerWallet.liveBalance -= tx.amount;
          ownerWallet.delta -= tx.amount;
          ownerWallet.totalDebits += tx.amount;
          ownerWallet.totalSpent += tx.amount;
        }
      }
    } else if (tx.type === "wallet_credit") {
      const targetTeamName = tx.toTeam || tx.fromTeam;
      if (targetTeamName) {
        const key = normKey(targetTeamName);
        const t = teamsMap.get(key);
        const w = walletsMap.get(key);
        if (t) t.balance += tx.amount;
        if (w) {
          w.liveBalance += tx.amount;
          w.delta += tx.amount;
          w.totalCredits += tx.amount;
        }
      }
    } else if (tx.type === "wallet_debit") {
      const targetTeamName = tx.fromTeam || tx.toTeam;
      if (targetTeamName) {
        const key = normKey(targetTeamName);
        const t = teamsMap.get(key);
        const w = walletsMap.get(key);
        if (t) t.balance = Math.max(0, t.balance - tx.amount);
        if (w) {
          const actualDebit = Math.min(w.liveBalance, tx.amount);
          w.liveBalance = Math.max(0, w.liveBalance - tx.amount);
          w.delta -= actualDebit;
          w.totalDebits += actualDebit;
        }
      }
    }
  }

  // Recompute counts & build final arrays
  const teams: SheetTeamSquad[] = [];
  const allPlayers: SheetSquadPlayer[] = [];
  const wallets: ManagerWalletAccount[] = [];

  for (const [key, t] of teamsMap.entries()) {
    const countsByPosition: Record<SheetPosition, number> = {
      GK: 0,
      DEF: 0,
      MID: 0,
      FWD: 0,
    };
    for (const p of t.players) {
      countsByPosition[p.position]++;
      allPlayers.push(p);
    }
    t.countsByPosition = countsByPosition;
    t.playerCount = t.players.length;
    teams.push(t);

    const w = walletsMap.get(key);
    if (w) {
      w.playerCount = t.players.length;
      w.meetsMinSquad = t.players.length >= MIN_SQUAD_PLAYERS;
      wallets.push(w);
    }
  }

  return { teams, allPlayers, wallets };
}
