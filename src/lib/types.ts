export type ScreenshotType = "match_result" | "points_table" | "unknown";

export interface TeamStanding {
  id?: string;
  pos: number;
  team: string;
  teamNormalized: string;
  P: number;
  W: number;
  D: number;
  L: number;
  GF: number;
  GA: number;
  GD: number;
  Pts: number;
  updatedAt?: string;
}

export interface ExtractedMatchData {
  homeTeam: string;
  awayTeam: string;
  homeScore: number | null;
  awayScore: number | null;
  /** Small data URL of the home team badge cropped from the screenshot (if detected) */
  homeLogo?: string | null;
  /** Small data URL of the away team badge cropped from the screenshot (if detected) */
  awayLogo?: string | null;
}

/** Map of normalized team name -> logo image URL (data URL or https URL) */
export type TeamLogoMap = Record<string, string>;

export interface ExtractedTableRow {
  team: string;
  P: number | null;
  W: number | null;
  D: number | null;
  L: number | null;
  GF: number | null;
  GA: number | null;
  GD?: number | null;
  Pts?: number | null;
}

export interface ExtractionResult {
  screenshotId: string;
  fileName: string;
  publicUrl: string;
  screenshotType: ScreenshotType;
  extractionEngine:
    | "gemini-vision"
    | "openai-vision"
    | "ai-vision-hybrid"
    | "tesseract-ocr";
  confidenceNote: string;
  unclearFields: string[];
  rawText: string;
  matchData?: ExtractedMatchData;
  tableRows?: ExtractedTableRow[];
}

export interface MatchRecord {
  id: string;
  homeTeam: string;
  awayTeam: string;
  homeScore: number;
  awayScore: number;
  matchSignature: string;
  screenshotId?: string | null;
  createdAt: string;
}

export interface FixtureRecord {
  id: string;
  round?: number;
  matchday?: number;
  leg: 1 | 2;
  homeTeam: string;
  awayTeam: string;
  /** ISO 8601 datetime string for the match */
  scheduledAt?: string | null;
  /** Result if already played */
  homeScore: number | null;
  awayScore: number | null;
  /** "scheduled" | "live" | "finished" */
  status: "scheduled" | "live" | "finished";
  createdAt: string;
}

export interface UploadedScreenshotRecord {
  id: string;
  fileName: string;
  mimeType: string;
  storagePath: string;
  publicUrl: string;
  screenshotType: ScreenshotType;
  extractionEngine: string;
  rawText: string;
  extractedPayload: Record<string, unknown>;
  confirmed: boolean;
  createdAt: string;
}

export type PlayerPosition =
  | "GK"
  | "CB"
  | "LB"
  | "RB"
  | "DMF"
  | "CMF"
  | "AMF"
  | "LMF"
  | "RMF"
  | "LWF"
  | "RWF"
  | "CF"
  | "SS";

export interface SquadPlayer {
  id: string;
  name: string;
  number?: number;
  position: PlayerPosition;
  rating?: number;
  isCaptain?: boolean;
  isKeyPlayer?: boolean;
  role: "starter" | "sub";
  /** Coordinates on 0..100 pitch system */
  pitchX?: number; // 0 (left) .. 100 (right)
  pitchY?: number; // 0 (opponent goal / top) .. 100 (own goal / bottom)
}

export interface TeamSquad {
  team: string;
  manager?: string;
  formation: string; // e.g. "4-3-3", "4-2-1-3", "4-4-2", "3-5-2", "4-2-3-1"
  playstyle?: string; // e.g. "Quick Counter", "Possession Game", "Long Ball Counter", "Out Wide"
  players: SquadPlayer[];
  updatedAt?: string;
}

export interface BidEntry {
  id: string;
  bidderTeam: string;
  amount: number;
  placedAt: string;
}

export interface PendingBidOffer {
  id: string;
  bidderTeam: string;
  amount: number;
  note?: string;
  requestedAt: string;
}

export interface BiddingAuctionItem {
  id: string;
  playerName: string;
  position: "GK" | "DEF" | "MID" | "FWD";
  fromTeam?: string | null;
  originalPrice?: number | null;
  basePrice: number;
  currentBid: number;
  highestBidder: string | null;
  /** Release clause = 150% of winning/current bid price (credited to seller if triggered) */
  releaseClause: number;
  /** Self-release refund = 20% of bought price (min 20M base value); remainder is loss */
  selfReleaseRefund?: number;
  durationSeconds: number;
  startedAt: string;
  endsAt: string;
  status: "active" | "awaiting_approval" | "sold" | "unsold";
  bids: BidEntry[];
  pendingOffers?: PendingBidOffer[];
  closedAt?: string | null;
  settledTransactionId?: string | null;
}

export interface WalletTransaction {
  id: string;
  type:
    | "auction_sold"
    | "release_clause"
    | "self_release"
    | "value_boost"
    | "wallet_credit"
    | "wallet_debit";
  playerName: string;
  position: "GK" | "DEF" | "MID" | "FWD";
  fromTeam: string | null; // Previous owner (credited on sale/RC or self-release)
  toTeam: string | null; // Buyer (debited on sale/RC; null on self-release)
  amount: number; // Buyer debit / Seller credit (or refund amount on self_release)
  originalPrice?: number | null;
  newReleaseClause?: number | null;
  lossAmount?: number | null;
  note?: string | null;
  auctionId?: string | null;
  createdAt: string;
}

