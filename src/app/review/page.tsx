"use client";

import { Suspense, useEffect, useState, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  Upload,
  Eye,
  FileText,
  ShieldAlert,
  Check,
  Layers,
} from "lucide-react";
import {
  ExtractedMatchData,
  ExtractedTableRow,
  ExtractionResult,
  MatchRecord,
  ScreenshotType,
  TeamLogoMap,
  TeamStanding,
} from "@/lib/types";
import {
  loadBackupTableStateFromSession,
  loadPendingExtractionsFromSession,
  safeParseJson,
  saveBackupTableStateToSession,
  savePendingExtractionsToSession,
} from "@/lib/client-session-backup";
import {
  applyMatchResultToTable,
  buildTableFromExtractedRows,
  checkHomeAwayDuplicate,
  normalizeTeamName,
  reverseMatchResultFromTable,
} from "@/lib/table-engine";
import { StandingsTable } from "@/components/StandingsTable";
import { TeamLogo, getTeamLogoUrl } from "@/components/TeamLogo";
import { AdminAuthModal } from "@/components/AdminAuthModal";

type ReviewItem = ExtractionResult & { confirmed?: boolean };

function ReviewContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const screenshotIdParam = searchParams.get("id");
  const screenshotIdsParam = searchParams.get("ids");

  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [batchItems, setBatchItems] = useState<ReviewItem[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [currentStandings, setCurrentStandings] = useState<TeamStanding[]>([]);
  const [recentMatches, setRecentMatches] = useState<MatchRecord[]>([]);
  const [teamLogos, setTeamLogos] = useState<TeamLogoMap>({});

  const [mode, setMode] = useState<ScreenshotType>("match_result");
  const [matchForm, setMatchForm] = useState<ExtractedMatchData>({
    homeTeam: "",
    awayTeam: "",
    homeScore: null,
    awayScore: null,
  });
  const [tableRowsForm, setTableRowsForm] = useState<ExtractedTableRow[]>([]);

  const [showRawText, setShowRawText] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const extraction = batchItems[activeIndex] ?? null;

  const existingTeamOptions = useMemo(() => {
    const fromStandings = currentStandings.map((s) => s.team);
    const fromMatches = recentMatches.flatMap((m) => [m.homeTeam, m.awayTeam]);
    const defaults = [
      "BLASTERS CTG FC",
      "Heisenberg",
      "Darkcrest FC",
      "J-Force",
      "Black Ninza",
      "Zenit",
      "Doom",
      "Samba Boys",
      "Veer Chattola",
      "Through Ball Merchant",
      "Rid Bull",
    ];
    return Array.from(
      new Set(
        [...fromStandings, ...fromMatches, ...defaults]
          .map((t) => t.trim())
          .filter(Boolean)
      )
    );
  }, [currentStandings, recentMatches]);

  function snapTeamToExistingList(raw: string, knownList: string[]): string {
    const cleaned = raw
      .replace(/([a-zA-Z0-9])\s*_\s*([a-zA-Z0-9])/g, "$1_$2")
      .replace(/\s+/g, " ")
      .trim();
    if (!cleaned) return "";
    const alnum = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
    const cAlnum = alnum(cleaned);
    for (const kt of knownList) {
      if (kt.toLowerCase() === cleaned.toLowerCase()) return kt;
    }
    if (cAlnum.length >= 3) {
      for (const kt of knownList) {
        if (alnum(kt) === cAlnum) return kt;
      }
      for (const kt of knownList) {
        const kAlnum = alnum(kt);
        if (
          kAlnum.length >= 5 &&
          (kAlnum.startsWith(cAlnum) || cAlnum.startsWith(kAlnum))
        ) {
          return kt;
        }
      }
    }
    return cleaned;
  }

  function handleSyncWithExistingTable() {
    if (mode === "match_result") {
      setMatchForm((prev) => ({
        ...prev,
        homeTeam: snapTeamToExistingList(prev.homeTeam, existingTeamOptions),
        awayTeam: snapTeamToExistingList(prev.awayTeam, existingTeamOptions),
      }));
      setSuccessMsg("Existing Table-এর দলের নামের সাথে ম্যাচ করা হয়েছে!");
    } else {
      setTableRowsForm((prev) =>
        prev.map((row) => ({
          ...row,
          team: snapTeamToExistingList(row.team, existingTeamOptions),
        }))
      );
      setSuccessMsg("সবগুলো দলের নাম Existing Table অনুযায়ী সিঙ্ক করা হয়েছে!");
    }
  }

  function hydrateFormFromExtraction(ext: ReviewItem) {
    const initialMode: ScreenshotType =
      ext.screenshotType === "points_table" ? "points_table" : "match_result";
    setMode(initialMode);

    if (ext.matchData) {
      setMatchForm({
        homeTeam: ext.matchData.homeTeam ?? "",
        awayTeam: ext.matchData.awayTeam ?? "",
        homeScore:
          ext.matchData.homeScore !== undefined
            ? ext.matchData.homeScore
            : null,
        awayScore:
          ext.matchData.awayScore !== undefined
            ? ext.matchData.awayScore
            : null,
      });
    } else {
      setMatchForm({
        homeTeam: "",
        awayTeam: "",
        homeScore: null,
        awayScore: null,
      });
    }

    if (ext.tableRows && ext.tableRows.length > 0) {
      setTableRowsForm(ext.tableRows);
    } else {
      setTableRowsForm([
        {
          team: "",
          P: 0,
          W: 0,
          D: 0,
          L: 0,
          GF: 0,
          GA: 0,
          GD: 0,
          Pts: 0,
        },
      ]);
    }
  }

  useEffect(() => {
    async function loadData() {
      setLoading(true);
      setErrorMsg(null);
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

        const query = screenshotIdsParam
          ? `?ids=${encodeURIComponent(screenshotIdsParam)}`
          : screenshotIdParam
          ? `?id=${encodeURIComponent(screenshotIdParam)}`
          : "";

        const sessionBackup = loadBackupTableStateFromSession();

        const [extRes, tableRes] = await Promise.all([
          fetch(`/api/extract${query}`, { cache: "no-store" }),
          fetch("/api/table", { cache: "no-store" }),
        ]);

        if (tableRes.ok) {
          const tData = await safeParseJson<{
            standings?: TeamStanding[];
            recentMatches?: MatchRecord[];
            teamLogos?: TeamLogoMap;
            storageMode?: "supabase" | "local-server";
          }>(tableRes);
          const srvStandings = tData.standings ?? [];
          const srvMatches = tData.recentMatches ?? [];

          if (srvStandings.length > 0 || tData.storageMode === "supabase") {
            setCurrentStandings(srvStandings);
            setRecentMatches(srvMatches);
            setTeamLogos(tData.teamLogos ?? {});
          } else if (sessionBackup) {
            setCurrentStandings(sessionBackup.standings);
            setRecentMatches(sessionBackup.recentMatches);
            setTeamLogos(sessionBackup.teamLogos ?? {});
          }
        } else if (sessionBackup) {
          setCurrentStandings(sessionBackup.standings);
          setRecentMatches(sessionBackup.recentMatches);
          setTeamLogos(sessionBackup.teamLogos ?? {});
        }

        const requestedIds = screenshotIdsParam
          ? screenshotIdsParam.split(",").map((s) => s.trim()).filter(Boolean)
          : screenshotIdParam
          ? [screenshotIdParam]
          : [];

        let items: ReviewItem[] = [];
        if (extRes.ok) {
          const extData = await safeParseJson<{
            extraction?: ReviewItem;
            extractions?: ReviewItem[];
          }>(extRes);
          items = Array.isArray(extData.extractions)
            ? extData.extractions
            : extData.extraction
            ? [extData.extraction]
            : [];
        }

        // If Vercel routed GET /api/extract to a different cold serverless container,
        // restore the pending extraction batch from sessionStorage.
        if (items.length === 0) {
          items = loadPendingExtractionsFromSession(requestedIds);
        }

        setBatchItems(items);
        if (items.length > 0) {
          setActiveIndex(0);
          hydrateFormFromExtraction(items[0]);
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Failed to load extracted screenshot data."
        );
      } finally {
        setLoading(false);
      }
    }

    loadData();
  }, [screenshotIdParam, screenshotIdsParam]);

  function handleSelectBatchIndex(idx: number) {
    if (idx < 0 || idx >= batchItems.length) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setActiveIndex(idx);
    hydrateFormFromExtraction(batchItems[idx]);
  }

  function handleSwapHomeAway() {
    setErrorMsg(null);
    setMatchForm((prev) => ({
      homeTeam: prev.awayTeam,
      awayTeam: prev.homeTeam,
      homeScore: prev.awayScore,
      awayScore: prev.homeScore,
    }));
  }

  // Check 1st Leg / 2nd Leg Home-Away status for the current matchForm
  const legStatus = useMemo(() => {
    if (
      mode !== "match_result" ||
      !matchForm.homeTeam.trim() ||
      !matchForm.awayTeam.trim()
    ) {
      return null;
    }
    const homeNorm = normalizeTeamName(matchForm.homeTeam);
    const awayNorm = normalizeTeamName(matchForm.awayTeam);
    if (!homeNorm || !awayNorm || homeNorm === awayNorm) return null;

    // Exclude the match associated with this screenshot if we are editing an already-confirmed screenshot
    const otherMatches = extraction?.screenshotId
      ? recentMatches.filter((m) => m.screenshotId !== extraction.screenshotId)
      : recentMatches;

    const dupCheck = checkHomeAwayDuplicate(otherMatches, {
      homeTeam: matchForm.homeTeam,
      awayTeam: matchForm.awayTeam,
    });

    const reversePlayed = otherMatches.find(
      (m) =>
        normalizeTeamName(m.homeTeam) === awayNorm &&
        normalizeTeamName(m.awayTeam) === homeNorm
    );

    return {
      isDuplicate: Boolean(dupCheck),
      reason: dupCheck ?? "",
      legNumber: reversePlayed ? 2 : 1,
      reversePlayed,
    };
  }, [mode, matchForm.homeTeam, matchForm.awayTeam, recentMatches, extraction?.screenshotId]);

  // Live preview of resulting standings before saving
  const previewStandings = useMemo(() => {
    try {
      if (mode === "match_result") {
        if (
          !matchForm.homeTeam.trim() ||
          !matchForm.awayTeam.trim() ||
          matchForm.homeScore === null ||
          matchForm.awayScore === null ||
          matchForm.homeScore < 0 ||
          matchForm.awayScore < 0
        ) {
          return null;
        }
        let baseStandings = currentStandings;
        if (extraction?.confirmed && extraction.screenshotId) {
          const prevMatch = recentMatches.find(
            (m) => m.screenshotId === extraction.screenshotId
          );
          if (prevMatch) {
            baseStandings = reverseMatchResultFromTable(baseStandings, {
              homeTeam: prevMatch.homeTeam,
              awayTeam: prevMatch.awayTeam,
              homeScore: prevMatch.homeScore,
              awayScore: prevMatch.awayScore,
            });
          }
        }
        return applyMatchResultToTable(baseStandings, {
          homeTeam: matchForm.homeTeam,
          awayTeam: matchForm.awayTeam,
          homeScore: Number(matchForm.homeScore),
          awayScore: Number(matchForm.awayScore),
        });
      }

      if (mode === "points_table") {
        const validRows = tableRowsForm.filter((r) => r.team.trim().length > 0);
        if (validRows.length === 0) return null;
        return buildTableFromExtractedRows(validRows);
      }
      return null;
    } catch {
      return null;
    }
  }, [mode, matchForm, tableRowsForm, currentStandings, extraction?.confirmed, extraction?.screenshotId, recentMatches]);

  function handleUpdateTableRow(
    idx: number,
    field: keyof ExtractedTableRow,
    rawValue: string
  ) {
    setTableRowsForm((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        if (field === "team") {
          return { ...row, team: rawValue };
        }
        const parsed =
          rawValue.trim() === "" ? null : Math.max(0, parseInt(rawValue, 10));
        const val = parsed !== null && !Number.isNaN(parsed) ? parsed : null;
        const updated = { ...row, [field]: val };

        const W = updated.W ?? 0;
        const D = updated.D ?? 0;
        const L = updated.L ?? 0;
        const GF = updated.GF ?? 0;
        const GA = updated.GA ?? 0;
        updated.P = W + D + L;
        updated.GD = GF - GA;
        updated.Pts = W * 3 + D;
        return updated;
      })
    );
  }

  function handleAddRow() {
    setTableRowsForm((prev) => [
      ...prev,
      {
        team: "",
        P: 0,
        W: 0,
        D: 0,
        L: 0,
        GF: 0,
        GA: 0,
        GD: 0,
        Pts: 0,
      },
    ]);
  }

  function handleRemoveRow(idx: number) {
    setTableRowsForm((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleConfirmAndSave() {
    if (!extraction) return;
    setIsSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const isEditingConfirmedMatch =
        Boolean(extraction.confirmed) && mode === "match_result";

      const res = await fetch("/api/table", {
        method: isEditingConfirmedMatch ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isEditingConfirmedMatch
            ? {
                action: "edit_match",
                screenshotId: extraction.screenshotId,
                matchData: matchForm,
                backupState: {
                  standings: currentStandings,
                  recentMatches,
                  teamLogos,
                },
              }
            : {
                screenshotId: extraction.screenshotId,
                screenshotType: mode,
                matchData: mode === "match_result" ? matchForm : undefined,
                tableRows: mode === "points_table" ? tableRowsForm : undefined,
                backupState: {
                  standings: currentStandings,
                  recentMatches,
                  teamLogos,
                },
              }
        ),
      });

      const data = await safeParseJson<{
        error?: string;
        message?: string;
        standings?: TeamStanding[];
        recentMatches?: MatchRecord[];
        teamLogos?: TeamLogoMap;
      }>(res);
      if (!res.ok) {
        throw new Error(data.error || "Failed to confirm and save data.");
      }

      const nextStandings = data.standings ?? currentStandings;
      const nextMatches = data.recentMatches ?? recentMatches;
      setCurrentStandings(nextStandings);
      setRecentMatches(nextMatches);
      if (data.teamLogos) setTeamLogos(data.teamLogos);
      saveBackupTableStateToSession({
        standings: nextStandings,
        recentMatches: nextMatches,
        teamLogos: data.teamLogos ?? teamLogos,
      });

      const updatedBatch = batchItems.map((item, idx) =>
        idx === activeIndex
          ? {
              ...item,
              confirmed: true,
              screenshotType: mode,
              matchData: mode === "match_result" ? matchForm : item.matchData,
              tableRows:
                mode === "points_table" ? tableRowsForm : item.tableRows,
            }
          : item
      );
      setBatchItems(updatedBatch);
      savePendingExtractionsToSession(updatedBatch);

      // Find next unconfirmed screenshot in batch
      const nextUnconfirmedIdx = updatedBatch.findIndex((item) => !item.confirmed);

      if (nextUnconfirmedIdx !== -1) {
        setSuccessMsg(
          `${data.message || "Saved!"} Moving to screenshot ${
            nextUnconfirmedIdx + 1
          } of ${updatedBatch.length}...`
        );
        setTimeout(() => {
          setActiveIndex(nextUnconfirmedIdx);
          hydrateFormFromExtraction(updatedBatch[nextUnconfirmedIdx]);
          setSuccessMsg(null);
        }, 700);
      } else {
        setSuccessMsg(data.message || "All screenshots confirmed and points table updated!");
        setTimeout(() => {
          router.push("/table?updated=1");
        }, 600);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not save points table."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleConfirmAllBatch() {
    setIsSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    let confirmedCount = 0;
    const errors: string[] = [];
    const updatedBatch = [...batchItems];

    let runningStandings = currentStandings;
    let runningMatches = recentMatches;

    for (let i = 0; i < updatedBatch.length; i++) {
      const item = updatedBatch[i];
      if (item.confirmed) continue;

      const itemType: ScreenshotType =
        i === activeIndex
          ? mode
          : item.screenshotType === "points_table"
          ? "points_table"
          : "match_result";

      const itemMatch = i === activeIndex ? matchForm : item.matchData;
      const itemRows = i === activeIndex ? tableRowsForm : item.tableRows;

      try {
        const res = await fetch("/api/table", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            screenshotId: item.screenshotId,
            screenshotType: itemType,
            matchData: itemType === "match_result" ? itemMatch : undefined,
            tableRows: itemType === "points_table" ? itemRows : undefined,
            backupState: {
              standings: runningStandings,
              recentMatches: runningMatches,
            },
          }),
        });
        const data = await safeParseJson<{
          error?: string;
          standings?: TeamStanding[];
          recentMatches?: MatchRecord[];
          teamLogos?: TeamLogoMap;
        }>(res);
        if (!res.ok) {
          errors.push(`${item.fileName}: ${data.error}`);
        } else {
          confirmedCount++;
          updatedBatch[i] = { ...item, confirmed: true };
          if (data.standings) {
            runningStandings = data.standings;
            setCurrentStandings(data.standings);
          }
          if (data.recentMatches) {
            runningMatches = data.recentMatches;
            setRecentMatches(data.recentMatches);
          }
          if (data.teamLogos) {
            setTeamLogos(data.teamLogos);
          }
          saveBackupTableStateToSession({
            standings: runningStandings,
            recentMatches: runningMatches,
            teamLogos: data.teamLogos ?? teamLogos,
          });
        }
      } catch (err) {
        errors.push(
          `${item.fileName}: ${
            err instanceof Error ? err.message : "Failed to save"
          }`
        );
      }
    }

    setBatchItems(updatedBatch);
    savePendingExtractionsToSession(updatedBatch);
    setIsSubmitting(false);

    if (errors.length > 0) {
      setErrorMsg(
        `Confirmed ${confirmedCount} screenshot(s). Issues: ${errors.join(" | ")}`
      );
    } else {
      setSuccessMsg(`Successfully confirmed all ${confirmedCount} screenshot(s)!`);
      setTimeout(() => {
        router.push("/table?updated=1");
      }, 600);
    }
  }

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center rounded-3xl border border-emerald-900/60 bg-[#0b1b14]/80 p-16 text-center">
        <Loader2 className="h-8 w-8 animate-spin text-emerald-400 mb-3" />
        <p className="text-base font-semibold text-white">
          Loading extracted screenshot data...
        </p>
      </div>
    );
  }

  if (authChecked && !isAdmin) {
    return (
      <>
        <div className="rounded-3xl border border-indigo-500/30 bg-[#0b1320]/85 p-10 text-center space-y-4">
          <ShieldAlert className="mx-auto h-10 w-10 text-indigo-400" />
          <h1 className="text-xl font-bold text-white">
            অ্যাডমিন অ্যাক্সেস প্রয়োজন (Admin Only)
          </h1>
          <p className="text-sm text-slate-300 max-w-md mx-auto">
            স্ক্রিনশট রিভিউ ও পয়েন্ট টেবিল কনফার্ম করার সুবিধা শুধুমাত্র টুর্নামেন্ট অ্যাডমিনের জন্য সংরক্ষিত।
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => setShowAuthModal(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:from-indigo-400 hover:to-blue-500 transition cursor-pointer"
            >
              <span>অ্যাডমিন লগইন করুন</span>
            </button>
            <Link
              href="/table"
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-5 py-2.5 text-sm font-bold text-emerald-300 hover:bg-emerald-500/25 transition"
            >
              <span>Points Table দেখুন</span>
            </Link>
          </div>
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

  if (!extraction) {
    return (
      <div className="rounded-3xl border border-emerald-900/60 bg-[#0b1b14]/80 p-10 text-center space-y-4">
        <ShieldAlert className="mx-auto h-10 w-10 text-amber-400" />
        <h1 className="text-xl font-bold text-white">
          No Extracted Screenshot Ready for Review
        </h1>
        <p className="text-sm text-emerald-200/70 max-w-md mx-auto">
          Upload a football match result screenshot or an existing points table screenshot first to inspect and confirm the extracted data.
        </p>
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-400 transition"
        >
          <Upload className="h-4 w-4" />
          <span>Go to Upload Screenshot</span>
        </Link>
      </div>
    );
  }

  const unconfirmedCount = batchItems.filter((i) => !i.confirmed).length;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-emerald-900/60 pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
              Engine: {extraction.extractionEngine}
            </span>
            {batchItems.length > 1 && (
              <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-xs font-semibold text-emerald-200">
                Screenshot {activeIndex + 1} of {batchItems.length}
              </span>
            )}
            {extraction.confirmed && (
              <span className="rounded-full bg-amber-500/20 border border-amber-400/40 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
                Already Confirmed
              </span>
            )}
          </div>
          <h1 className="text-2xl font-extrabold text-white sm:text-3xl">
            Review &amp; Verify Extracted Data
          </h1>
          <p className="text-sm text-emerald-100/70">
            {extraction.confidenceNote} Check every team name and number below before confirming.
          </p>
        </div>

        <Link
          href="/"
          className="inline-flex items-center gap-2 self-start rounded-xl border border-emerald-800/70 bg-emerald-950/60 px-4 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-900/70 transition"
        >
          <Upload className="h-3.5 w-3.5" />
          <span>Upload More Screenshots</span>
        </Link>
      </div>

      {/* Multi-Screenshot Batch Queue Bar */}
      {batchItems.length > 1 && (
        <div className="rounded-2xl border border-emerald-800/60 bg-[#0b1b14]/90 p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
              <Layers className="h-4 w-4 text-emerald-400" />
              <span>
                Uploaded Batch ({batchItems.length} Screenshots &bull;{" "}
                {unconfirmedCount} Pending)
              </span>
            </div>
            {unconfirmedCount > 1 && (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleConfirmAllBatch}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/40 px-3 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500 hover:text-slate-950 transition cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Confirm All Pending ({unconfirmedCount})</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {batchItems.map((item, idx) => {
              const isSelected = idx === activeIndex;
              const summary =
                item.matchData && item.matchData.homeTeam
                  ? `${item.matchData.homeTeam} ${item.matchData.homeScore ?? "?"}-${
                      item.matchData.awayScore ?? "?"
                    } ${item.matchData.awayTeam}`
                  : item.fileName;

              return (
                <button
                  key={item.screenshotId || idx}
                  type="button"
                  onClick={() => handleSelectBatchIndex(idx)}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition cursor-pointer ${
                    isSelected
                      ? "border-emerald-400 bg-emerald-500/20 text-white shadow-sm"
                      : item.confirmed
                      ? "border-emerald-900/60 bg-emerald-950/30 text-emerald-300/70"
                      : "border-emerald-900/70 bg-[#07120d] text-emerald-100/80 hover:border-emerald-700"
                  }`}
                >
                  <span className="font-bold">#{idx + 1}</span>
                  <span className="max-w-[180px] truncate">{summary}</span>
                  {item.confirmed ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                  ) : (
                    <span className="h-2 w-2 rounded-full bg-amber-400 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Unclear Fields Warning Banner */}
      {extraction.unclearFields && extraction.unclearFields.length > 0 && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-950/30 p-4 text-amber-200">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-400 mt-0.5" />
            <div className="space-y-1 text-xs sm:text-sm">
              <p className="font-bold text-amber-300">
                Attention: Some information was unclear in the screenshot (no values were guessed):
              </p>
              <ul className="list-disc pl-5 space-y-0.5">
                {extraction.unclearFields.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Top Grid: Screenshot Preview + Editable Form */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left 5 cols: Uploaded Screenshot & Raw OCR Text */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl border border-emerald-800/60 bg-[#0b1b14]/90 p-5 shadow-xl space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Eye className="h-4 w-4 text-emerald-400" />
                <span className="truncate max-w-[210px]">
                  {extraction.fileName}
                </span>
              </h2>
              <button
                type="button"
                onClick={() => setShowRawText((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 hover:text-emerald-300 cursor-pointer"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>{showRawText ? "Hide Raw OCR Text" : "Show Raw OCR Text"}</span>
              </button>
            </div>

            <div className="flex items-center justify-center overflow-hidden rounded-xl border border-emerald-900/70 bg-[#060f0b] p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={extraction.publicUrl}
                alt={extraction.fileName}
                className="max-h-72 w-auto rounded-lg object-contain"
              />
            </div>

            {showRawText && (
              <div className="rounded-xl border border-emerald-900/80 bg-[#050c09] p-3">
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                  Raw OCR / Vision Text Output:
                </p>
                <pre className="max-h-40 overflow-auto whitespace-pre-wrap text-xs font-mono text-emerald-100/80">
                  {extraction.rawText || "(No raw text detected)"}
                </pre>
              </div>
            )}
          </div>
        </div>

        {/* Right 7 cols: Mode Switcher & Editable Extraction Form */}
        <div className="lg:col-span-7 space-y-5">
          <div className="rounded-2xl border border-emerald-800/60 bg-[#0b1b14]/90 p-6 shadow-xl space-y-6">
            {/* Screenshot Type Selector */}
            <div className="space-y-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-emerald-300">
                Screenshot Type
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setMode("match_result")}
                  className={`rounded-xl border px-4 py-3 text-left transition cursor-pointer ${
                    mode === "match_result"
                      ? "border-emerald-400 bg-emerald-500/15 text-white"
                      : "border-emerald-900/70 bg-[#07120d] text-emerald-200/70 hover:text-white"
                  }`}
                >
                  <p className="text-sm font-bold">Match Score Screenshot</p>
                  <p className="text-[11px] text-emerald-200/60">
                    Two teams &amp; scores &rarr; updates existing table
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setMode("points_table")}
                  className={`rounded-xl border px-4 py-3 text-left transition cursor-pointer ${
                    mode === "points_table"
                      ? "border-emerald-400 bg-emerald-500/15 text-white"
                      : "border-emerald-900/70 bg-[#07120d] text-emerald-200/70 hover:text-white"
                  }`}
                >
                  <p className="text-sm font-bold">Existing Points Table</p>
                  <p className="text-[11px] text-emerald-200/60">
                    Full standings rows &rarr; creates table from stats
                  </p>
                </button>
              </div>
            </div>

            {/* Mode A: Match Score Form */}
            {mode === "match_result" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-emerald-200/80">
                      Home &amp; Away Leg Fixture:
                    </span>
                    {legStatus && !legStatus.isDuplicate && (
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          legStatus.legNumber === 2
                            ? "bg-sky-500/20 border border-sky-400/40 text-sky-300"
                            : "bg-emerald-500/20 border border-emerald-400/40 text-emerald-300"
                        }`}
                      >
                        {legStatus.legNumber === 2
                          ? "2nd Leg (Return Fixture)"
                          : "1st Leg (Home vs Away)"}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleSwapHomeAway}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500 hover:text-slate-950 transition cursor-pointer"
                    title="Swap Home Team and Away Team (along with their scores) for 2nd Leg"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                    <span>Swap Home &#8644; Away (2nd Leg)</span>
                  </button>
                </div>

                {/* Duplicate Home/Away Leg Warning with 1-Click 2nd Leg Swap */}
                {legStatus?.isDuplicate && (
                  <div className="rounded-xl border border-amber-500/50 bg-amber-950/35 p-3.5 text-xs text-amber-200 space-y-2">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
                      <div className="space-y-1.5">
                        <p className="font-semibold text-amber-300">
                          {legStatus.reason}
                        </p>
                        {!legStatus.reversePlayed && (
                          <button
                            type="button"
                            onClick={handleSwapHomeAway}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300 transition cursor-pointer"
                          >
                            <ArrowLeftRight className="h-3.5 w-3.5" />
                            <span>
                              Switch to 2nd Leg ({matchForm.awayTeam} [Home] vs{" "}
                              {matchForm.homeTeam} [Away])
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                <div className="rounded-xl border border-emerald-800/50 bg-[#07130e] p-4">
                  {/* Small logo preview row above the score grid */}
                  {(matchForm.homeTeam.trim() || matchForm.awayTeam.trim()) && (
                    <div className="mb-3 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        {matchForm.homeTeam.trim() && (
                          <>
                            <TeamLogo
                              team={matchForm.homeTeam}
                              logoUrl={getTeamLogoUrl(teamLogos, matchForm.homeTeam)}
                              size={28}
                            />
                            <span className="text-xs font-semibold text-white">
                              {matchForm.homeTeam}
                            </span>
                          </>
                        )}
                      </div>
                      {matchForm.homeTeam.trim() && matchForm.awayTeam.trim() && (
                        <span className="text-xs font-bold text-emerald-400">vs</span>
                      )}
                      <div className="flex items-center gap-2">
                        {matchForm.awayTeam.trim() && (
                          <>
                            <span className="text-xs font-semibold text-white">
                              {matchForm.awayTeam}
                            </span>
                            <TeamLogo
                              team={matchForm.awayTeam}
                              logoUrl={getTeamLogoUrl(teamLogos, matchForm.awayTeam)}
                              size={28}
                            />
                          </>
                        )}
                      </div>
                    </div>
                  )}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-11 sm:items-end">
                    <div className="sm:col-span-4">
                      <label className="mb-1 block text-xs font-semibold text-emerald-200">
                        Home Team (1st / 2nd Leg Host)
                      </label>
                      <input
                        type="text"
                        value={matchForm.homeTeam}
                        onChange={(e) =>
                          setMatchForm((prev) => ({
                            ...prev,
                            homeTeam: e.target.value,
                          }))
                        }
                        placeholder="e.g. jahid_xgaming / Zenit"
                        className={`w-full rounded-lg border px-3 py-2 text-sm text-white outline-none transition ${
                          !matchForm.homeTeam.trim()
                            ? "border-amber-500/70 bg-amber-950/20"
                            : "border-emerald-800 bg-[#0b1b14] focus:border-emerald-400"
                        }`}
                      />
                      {existingTeamOptions.length > 0 && (
                        <select
                          value=""
                          onChange={(e) => {
                            if (e.target.value) {
                              setMatchForm((prev) => ({
                                ...prev,
                                homeTeam: e.target.value,
                              }));
                            }
                          }}
                          className="mt-1.5 w-full rounded-lg border border-emerald-800/70 bg-[#08150f] px-2.5 py-1.5 text-[11px] font-medium text-emerald-300 outline-none focus:border-emerald-400 cursor-pointer"
                        >
                          <option value="">
                            ⚡ Existing Table থেকে Home Team সিলেক্ট করুন...
                          </option>
                          {existingTeamOptions.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    <div className="sm:col-span-1">
                      <label className="mb-1 block text-xs font-semibold text-center text-emerald-200">
                        Score
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={
                          matchForm.homeScore === null
                            ? ""
                            : matchForm.homeScore
                        }
                        onChange={(e) =>
                          setMatchForm((prev) => ({
                            ...prev,
                            homeScore:
                              e.target.value === ""
                                ? null
                                : Math.max(0, parseInt(e.target.value, 10)),
                          }))
                        }
                        placeholder="?"
                        className={`w-full rounded-lg border px-2 py-2 text-center text-base font-bold text-white outline-none ${
                          matchForm.homeScore === null
                            ? "border-amber-500/70 bg-amber-950/20"
                            : "border-emerald-800 bg-[#0b1b14] focus:border-emerald-400"
                        }`}
                      />
                    </div>

                    <div className="hidden sm:flex sm:col-span-1 items-center justify-center pb-2 text-sm font-bold text-emerald-400">
                      VS
                    </div>

                    <div className="sm:col-span-1">
                      <label className="mb-1 block text-xs font-semibold text-center text-emerald-200">
                        Score
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={
                          matchForm.awayScore === null
                            ? ""
                            : matchForm.awayScore
                        }
                        onChange={(e) =>
                          setMatchForm((prev) => ({
                            ...prev,
                            awayScore:
                              e.target.value === ""
                                ? null
                                : Math.max(0, parseInt(e.target.value, 10)),
                          }))
                        }
                        placeholder="?"
                        className={`w-full rounded-lg border px-2 py-2 text-center text-base font-bold text-white outline-none ${
                          matchForm.awayScore === null
                            ? "border-amber-500/70 bg-amber-950/20"
                            : "border-emerald-800 bg-[#0b1b14] focus:border-emerald-400"
                        }`}
                      />
                    </div>

                    <div className="sm:col-span-4">
                      <label className="mb-1 block text-xs font-semibold text-emerald-200">
                        Away Team
                      </label>
                      <input
                        type="text"
                        value={matchForm.awayTeam}
                        onChange={(e) =>
                          setMatchForm((prev) => ({
                            ...prev,
                            awayTeam: e.target.value,
                          }))
                        }
                        placeholder="e.g. Black Ninza / jahid_xgaming"
                        className={`w-full rounded-lg border px-3 py-2 text-sm text-white outline-none transition ${
                          !matchForm.awayTeam.trim()
                            ? "border-amber-500/70 bg-amber-950/20"
                            : "border-emerald-800 bg-[#0b1b14] focus:border-emerald-400"
                        }`}
                      />
                      {existingTeamOptions.length > 0 && (
                        <select
                          value=""
                          onChange={(e) => {
                            if (e.target.value) {
                              setMatchForm((prev) => ({
                                ...prev,
                                awayTeam: e.target.value,
                              }));
                            }
                          }}
                          className="mt-1.5 w-full rounded-lg border border-emerald-800/70 bg-[#08150f] px-2.5 py-1.5 text-[11px] font-medium text-emerald-300 outline-none focus:border-emerald-400 cursor-pointer"
                        >
                          <option value="">
                            ⚡ Existing Table থেকে Away Team সিলেক্ট করুন...
                          </option>
                          {existingTeamOptions.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Mode B: Points Table Form */}
            {mode === "points_table" && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-emerald-200/75">
                    Edit extracted team names and stats below.{" "}
                    <strong className="text-white">P</strong>,{" "}
                    <strong className="text-white">GD</strong>, and{" "}
                    <strong className="text-white">Pts</strong> are automatically verified from W, D, L, GF, GA.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSyncWithExistingTable}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-500/50 bg-amber-500/15 px-2.5 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/25 transition cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Existing Table-এর নামের সাথে মিলে নিন</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleAddRow}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-600/60 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 transition cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add Team Row</span>
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-xl border border-emerald-800/60 bg-[#07130e]">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-emerald-900/70 bg-emerald-950/60 text-emerald-300">
                        <th className="py-2.5 px-2.5">Team Name</th>
                        <th className="py-2.5 px-1.5 text-center w-14">W</th>
                        <th className="py-2.5 px-1.5 text-center w-14">D</th>
                        <th className="py-2.5 px-1.5 text-center w-14">L</th>
                        <th className="py-2.5 px-1.5 text-center w-14">GF</th>
                        <th className="py-2.5 px-1.5 text-center w-14">GA</th>
                        <th className="py-2.5 px-1.5 text-center w-12 text-emerald-200/60">
                          P
                        </th>
                        <th className="py-2.5 px-1.5 text-center w-12 text-emerald-200/60">
                          GD
                        </th>
                        <th className="py-2.5 px-1.5 text-center w-12 text-emerald-300">
                          Pts
                        </th>
                        <th className="py-2.5 px-2 w-10"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-emerald-900/40">
                      {tableRowsForm.map((row, idx) => {
                        const W = row.W ?? 0;
                        const D = row.D ?? 0;
                        const L = row.L ?? 0;
                        const GF = row.GF ?? 0;
                        const GA = row.GA ?? 0;
                        const calcP = W + D + L;
                        const calcGD = GF - GA;
                        const calcPts = W * 3 + D;

                        return (
                          <tr key={idx}>
                            <td className="p-1.5">
                              <input
                                type="text"
                                value={row.team}
                                onChange={(e) =>
                                  handleUpdateTableRow(idx, "team", e.target.value)
                                }
                                placeholder="Team name"
                                className={`w-full min-w-[120px] rounded border px-2 py-1.5 text-xs text-white outline-none ${
                                  !row.team.trim()
                                    ? "border-amber-500/70 bg-amber-950/25"
                                    : "border-emerald-800/80 bg-[#0b1b14]"
                                }`}
                              />
                            </td>
                            {(["W", "D", "L", "GF", "GA"] as const).map(
                              (statKey) => (
                                <td key={statKey} className="p-1">
                                  <input
                                    type="number"
                                    min={0}
                                    value={
                                      row[statKey] === null ||
                                      row[statKey] === undefined
                                        ? ""
                                        : row[statKey]
                                    }
                                    onChange={(e) =>
                                      handleUpdateTableRow(
                                        idx,
                                        statKey,
                                        e.target.value
                                      )
                                    }
                                    placeholder="?"
                                    className={`w-12 rounded border px-1.5 py-1.5 text-center text-xs text-white outline-none ${
                                      row[statKey] === null ||
                                      row[statKey] === undefined
                                        ? "border-amber-500/70 bg-amber-950/25"
                                        : "border-emerald-800/80 bg-[#0b1b14]"
                                    }`}
                                  />
                                </td>
                              )
                            )}
                            <td className="p-1.5 text-center font-medium text-slate-300">
                              {calcP}
                            </td>
                            <td className="p-1.5 text-center font-medium text-slate-300">
                              {calcGD > 0 ? `+${calcGD}` : calcGD}
                            </td>
                            <td className="p-1.5 text-center font-bold text-emerald-300">
                              {calcPts}
                            </td>
                            <td className="p-1.5 text-center">
                              <button
                                type="button"
                                onClick={() => handleRemoveRow(idx)}
                                className="rounded p-1 text-rose-400 hover:bg-rose-950/50 transition cursor-pointer"
                                title="Remove row"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Error / Success Messages */}
            {errorMsg && (
              <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-950/40 p-3.5 text-xs sm:text-sm text-rose-200">
                <AlertTriangle className="h-5 w-5 shrink-0 text-rose-400" />
                <span>{errorMsg}</span>
              </div>
            )}

            {successMsg && (
              <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-950/50 p-3.5 text-xs sm:text-sm text-emerald-200">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                <span>{successMsg}</span>
              </div>
            )}

            {/* Confirm / Edit Action Button */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleConfirmAndSave}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-6 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Saving to Database...</span>
                  </>
                ) : extraction.confirmed ? (
                  <>
                    <Pencil className="h-4 w-4" />
                    <span>
                      {mode === "match_result"
                        ? "Save Edited Match & Recalculate Table"
                        : "Update Points Table"}
                    </span>
                  </>
                ) : (
                  <>
                    <Check className="h-4 w-4" />
                    <span>
                      {mode === "match_result"
                        ? "Confirm Match & Update Points Table"
                        : "Confirm & Save Points Table"}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Live Preview of Resulting Points Table */}
      {previewStandings && previewStandings.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-white">
              Live Preview: Resulting Points Table After Confirmation
            </h2>
            <span className="text-xs text-emerald-300">
              Sorted by Pts &rarr; GD &rarr; GF
            </span>
          </div>
          <StandingsTable standings={previewStandings} teamLogos={teamLogos} />
        </section>
      )}
    </div>
  );
}

export default function ExtractedDataReviewPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center p-16 text-emerald-300">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" />
          <span>Loading review page...</span>
        </div>
      }
    >
      <ReviewContent />
    </Suspense>
  );
}

