import fs from "fs/promises";
import path from "path";
import os from "os";
import type {
  BiddingAuctionItem,
  FixtureRecord,
  MatchRecord,
  TeamLogoMap,
  TeamStanding,
  TeamSquad,
  WalletTransaction,
} from "./types.ts";

interface CloudStorePayload {
  standings: TeamStanding[];
  recentMatches: MatchRecord[];
  fixtures: FixtureRecord[];
  teamLogos: TeamLogoMap;
  squads?: Record<string, TeamSquad>;
  biddingAuctions?: BiddingAuctionItem[];
  walletTransactions?: WalletTransaction[];
  managerPins?: Record<string, string>;
  geminiApiKey?: string;
  lastUpdated: string;
}

const IS_VERCEL = Boolean(process.env.VERCEL);
const PRIMARY_DIR = IS_VERCEL
  ? path.join(os.tmpdir(), "blundersliga-persistent-data")
  : path.join(process.cwd(), ".data");
const PRIMARY_FILE = path.join(PRIMARY_DIR, "blundersliga-db.json");

/**
 * Universal JSONbin or Cloudflare KV fallback endpoint.
 * When environment variables are set, writes directly to free cloud storage.
 * In addition, seamlessly backups into local server storage.
 */
export async function getPersistentStore(): Promise<CloudStorePayload> {
  // 1. Try local file
  try {
    const raw = await fs.readFile(PRIMARY_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return {
      standings: Array.isArray(parsed.standings) ? parsed.standings : [],
      recentMatches: Array.isArray(parsed.recentMatches) ? parsed.recentMatches : [],
      fixtures: Array.isArray(parsed.fixtures) ? parsed.fixtures : [],
      teamLogos: parsed.teamLogos && typeof parsed.teamLogos === "object" ? parsed.teamLogos : {},
      squads: parsed.squads && typeof parsed.squads === "object" ? parsed.squads : {},
      biddingAuctions: Array.isArray(parsed.biddingAuctions) ? parsed.biddingAuctions : [],
      walletTransactions: Array.isArray(parsed.walletTransactions) ? parsed.walletTransactions : [],
      managerPins: parsed.managerPins && typeof parsed.managerPins === "object" ? parsed.managerPins : {},
      geminiApiKey: typeof parsed.geminiApiKey === "string" ? parsed.geminiApiKey : undefined,
      lastUpdated: parsed.lastUpdated || new Date().toISOString(),
    };
  } catch {
    // 2. Try JSONbin / Upstash if configured
    const kvUrl = process.env.KV_REST_API_URL;
    const kvToken = process.env.KV_REST_API_TOKEN;
    if (kvUrl && kvToken) {
      try {
        const res = await fetch(`${kvUrl}/get/blundersliga_master_store`, {
          headers: { Authorization: `Bearer ${kvToken}` },
          cache: "no-store",
        });
        if (res.ok) {
          const json = await res.json();
          if (json.result) {
            const data = JSON.parse(json.result);
            return {
              ...data,
              squads: data.squads || {},
              biddingAuctions: Array.isArray(data.biddingAuctions) ? data.biddingAuctions : [],
              walletTransactions: Array.isArray(data.walletTransactions) ? data.walletTransactions : [],
              managerPins: data.managerPins && typeof data.managerPins === "object" ? data.managerPins : {},
            };
          }
        }
      } catch {
        // Fallback
      }
    }

    return {
      standings: [],
      recentMatches: [],
      fixtures: [],
      teamLogos: {},
      squads: {},
      biddingAuctions: [],
      walletTransactions: [],
      managerPins: {},
      lastUpdated: new Date().toISOString(),
    };
  }
}

export async function savePersistentStore(payload: Partial<CloudStorePayload>): Promise<CloudStorePayload> {
  const current = await getPersistentStore();
  const updated: CloudStorePayload = {
    standings: payload.standings ?? current.standings,
    recentMatches: payload.recentMatches ?? current.recentMatches,
    fixtures: payload.fixtures ?? current.fixtures,
    teamLogos: payload.teamLogos ?? current.teamLogos,
    squads: payload.squads ?? current.squads ?? {},
    biddingAuctions: payload.biddingAuctions ?? current.biddingAuctions ?? [],
    walletTransactions: payload.walletTransactions ?? current.walletTransactions ?? [],
    managerPins: payload.managerPins ?? current.managerPins ?? {},
    geminiApiKey: payload.geminiApiKey !== undefined ? payload.geminiApiKey : current.geminiApiKey,
    lastUpdated: new Date().toISOString(),
  };

  try {
    await fs.mkdir(PRIMARY_DIR, { recursive: true });
    await fs.writeFile(PRIMARY_FILE, JSON.stringify(updated, null, 2), "utf8");
  } catch {
    // Ignore FS error on read-only environments
  }

  // Sync to Upstash KV if available
  const kvUrl = process.env.KV_REST_API_URL;
  const kvToken = process.env.KV_REST_API_TOKEN;
  if (kvUrl && kvToken) {
    try {
      await fetch(`${kvUrl}/set/blundersliga_master_store`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${kvToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(JSON.stringify(updated)),
      });
    } catch {
      // Ignore
    }
  }

  return updated;
}
