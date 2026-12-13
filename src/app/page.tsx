"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Upload,
  Image as ImageIcon,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  Sparkles,
  FileImage,
  Table2,
  Calendar,
  ShieldCheck,
  X,
  Users,
  TrendingUp,
} from "lucide-react";
import { StandingsTable } from "@/components/StandingsTable";
import { AdminAuthModal } from "@/components/AdminAuthModal";
import {
  loadBackupTableStateFromSession,
  safeParseJson,
  saveBackupTableStateToSession,
  savePendingExtractionsToSession,
} from "@/lib/client-session-backup";
import { ExtractionResult, MatchRecord, TeamStanding } from "@/lib/types";

const ACCEPTED_MIME_TYPES = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
];

interface SelectedScreenshotItem {
  file: File;
  previewUrl: string;
}

export default function HomeAndUploadPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedItems, setSelectedItems] = useState<SelectedScreenshotItem[]>(
    []
  );
  const [isDragging, setIsDragging] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [standings, setStandings] = useState<TeamStanding[]>([]);
  const [storageMode, setStorageMode] = useState<"supabase" | "local-server">(
    "supabase"
  );
  const [isLoadingTable, setIsLoadingTable] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);

  useEffect(() => {
    async function fetchCurrentTable() {
      let adminFlag = false;
      try {
        const authRes = await fetch("/api/auth", { cache: "no-store" });
        if (authRes.ok) {
          const authData = await authRes.json();
          adminFlag = Boolean(authData.isAdmin);
          setIsAdmin(adminFlag);
        }
      } catch {
        setIsAdmin(false);
      } finally {
        setAuthChecked(true);
      }

      try {
        const res = await fetch("/api/table", { cache: "no-store" });
        if (res.ok) {
          const data = await safeParseJson<{
            standings?: TeamStanding[];
            recentMatches?: MatchRecord[];
            storageMode?: "supabase" | "local-server";
          }>(res);
          const serverStandings = data.standings ?? [];
          if (data.storageMode) setStorageMode(data.storageMode);

          if (serverStandings.length > 0) {
            setStandings(serverStandings);
            saveBackupTableStateToSession({
              standings: serverStandings,
              recentMatches: data.recentMatches ?? [],
            });
          } else {
            const backup = loadBackupTableStateFromSession();
            if (backup && backup.standings.length > 0) {
              setStandings(backup.standings);
              // Auto-sync back to server only when authenticated as admin
              if (adminFlag) {
                fetch("/api/table", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    action: "sync_backup",
                    backupState: {
                      standings: backup.standings,
                      recentMatches: backup.recentMatches,
                      teamLogos: backup.teamLogos,
                    },
                  }),
                }).catch(() => {});
              }
            }
          }
        }
      } catch {
        // Ignore initial fetch errors on home page
      } finally {
        setIsLoadingTable(false);
      }
    }
    fetchCurrentTable();
  }, []);

  function handleFilesSelection(fileList: FileList | File[] | null) {
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!fileList || fileList.length === 0) {
      return;
    }

    const incoming = Array.from(fileList);
    const validNewItems: SelectedScreenshotItem[] = [];

    for (const file of incoming) {
      if (!ACCEPTED_MIME_TYPES.includes(file.type.toLowerCase())) {
        setErrorMsg(
          `Invalid file format (${file.type || "unknown"}) for "${file.name}". Please upload JPG, JPEG, PNG, or WebP screenshots.`
        );
        return;
      }

      if (file.size > 10 * 1024 * 1024) {
        setErrorMsg(
          `File "${file.name}" exceeds 10MB. Please choose smaller screenshots.`
        );
        return;
      }

      validNewItems.push({
        file,
        previewUrl: URL.createObjectURL(file),
      });
    }

    setSelectedItems((prev) => [...prev, ...validNewItems]);
  }

  function handleRemoveItem(index: number) {
    setSelectedItems((prev) => {
      const target = prev[index];
      if (target?.previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((_, idx) => idx !== index);
    });
  }

  function handleClearAll() {
    selectedItems.forEach((item) => {
      if (item.previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(item.previewUrl);
      }
    });
    setSelectedItems([]);
    setErrorMsg(null);
    setSuccessMsg(null);
  }

  async function handleLoadSampleScreenshot(type: "table" | "match") {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`/api/sample-screenshot?type=${type}`);
      if (!res.ok) throw new Error("Failed to generate sample screenshot.");
      const blob = await res.blob();
      const fileName =
        type === "table"
          ? "sample-points-table.png"
          : "sample-match-result.png";
      const file = new File([blob], fileName, { type: "image/png" });
      handleFilesSelection([file]);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not load sample screenshot."
      );
    }
  }

  async function handleUploadAndExtract() {
    if (selectedItems.length === 0) {
      setErrorMsg("Please select at least one screenshot image first.");
      return;
    }

    setIsExtracting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const formData = new FormData();
      for (const item of selectedItems) {
        formData.append("files", item.file);
      }

      const knownTeamsList = Array.from(
        new Set(
          standings
            .map((s) => s.team.trim())
            .filter(Boolean)
        )
      );
      if (knownTeamsList.length > 0) {
        formData.append("knownTeams", JSON.stringify(knownTeamsList));
      }

      const res = await fetch("/api/extract", {
        method: "POST",
        body: formData,
      });

      const data = await safeParseJson<{
        error?: string;
        extraction?: ExtractionResult;
        extractions?: ExtractionResult[];
      }>(res);

      if (!res.ok) {
        throw new Error(
          data.error || "Failed to extract data from screenshot(s)."
        );
      }

      const extractions = Array.isArray(data.extractions)
        ? data.extractions
        : data.extraction
        ? [data.extraction]
        : [];

      savePendingExtractionsToSession(extractions);

      const ids = extractions
        .map((e: { screenshotId?: string }) => e.screenshotId)
        .filter((x): x is string => Boolean(x));

      setSuccessMsg(
        `Extracted ${extractions.length} screenshot(s)! Redirecting to Extracted Data Review...`
      );

      if (ids.length > 1) {
        router.push(`/review?ids=${encodeURIComponent(ids.join(","))}`);
      } else if (ids.length === 1) {
        router.push(`/review?id=${encodeURIComponent(ids[0])}`);
      } else {
        router.push("/review");
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "An unexpected error occurred during screenshot extraction."
      );
    } finally {
      setIsExtracting(false);
    }
  }

  return (
    <div className="space-y-10">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-amber-500/40 bg-gradient-to-br from-[#0c261b]/90 via-[#081710]/95 to-[#050e09]/95 p-6 sm:p-8 shadow-[0_0_50px_-12px_rgba(16,185,129,0.25)] backdrop-blur-xl">
        <div
          className="absolute inset-0 bg-cover bg-[position:85%_20%] opacity-25 pointer-events-none"
          style={{ backgroundImage: "url('/blundersliga-founder.jpg')" }}
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#06100b] via-[#06100b]/80 to-[#06100b]/50 pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row items-center justify-between gap-6">
          {/* Left Column: Info & Action */}
          <div className="max-w-xl space-y-3.5">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/50 bg-amber-500/15 px-3.5 py-1 text-xs font-bold text-amber-300 shadow-[0_0_15px_rgba(245,158,11,0.25)]">
              <Sparkles className="h-3.5 w-3.5 text-amber-400 animate-pulse" />
              <span>Honour &bull; Vision &bull; Legacy</span>
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-5xl drop-shadow-[0_2px_15px_rgba(0,0,0,0.8)]">
              Blunders<span className="bg-gradient-to-r from-emerald-400 to-teal-300 bg-clip-text text-transparent">liga</span>
            </h1>
            <p className="text-sm leading-relaxed text-emerald-100/90 sm:text-base">
              Upload one or multiple <strong className="text-white">match score screenshots</strong> or an{" "}
              <strong className="text-white">existing points table screenshot</strong>.
              Review and verify the extracted data before creating or updating the standings.
            </p>
            <div className="pt-2 flex flex-wrap gap-2.5">
              <Link
                href="/table"
                className="inline-flex items-center gap-2 rounded-xl border border-emerald-400/60 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 px-5 py-2.5 text-sm font-extrabold text-slate-950 transition shadow-[0_0_20px_rgba(16,185,129,0.4)] hover:scale-105 duration-200"
              >
                <Table2 className="h-4 w-4" />
                <span>View Points Table ({standings.length})</span>
              </Link>
              <Link
                href="/fixtures"
                className="inline-flex items-center gap-2 rounded-xl border border-amber-500/50 bg-amber-500/20 hover:bg-amber-500/30 px-5 py-2.5 text-sm font-bold text-amber-300 transition shadow-[0_0_15px_rgba(245,158,11,0.2)] hover:scale-105 duration-200"
              >
                <Calendar className="h-4 w-4" />
                <span>ফিক্সচার ও শিডিউল</span>
              </Link>
              <Link
                href="/roadmap"
                className="inline-flex items-center gap-2 rounded-xl border border-amber-500/50 bg-gradient-to-r from-amber-500/20 to-yellow-500/20 hover:from-amber-500/30 hover:to-yellow-500/30 px-5 py-2.5 text-sm font-bold text-amber-300 transition shadow-[0_0_15px_rgba(245,158,11,0.2)] hover:scale-105 duration-200"
              >
                <TrendingUp className="h-4 w-4" />
                <span>ফিফা রোডম্যাপ</span>
              </Link>
              <Link
                href="/squads"
                className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/50 bg-emerald-500/20 hover:bg-emerald-500/30 px-5 py-2.5 text-sm font-bold text-emerald-300 transition shadow-[0_0_15px_rgba(16,185,129,0.2)] hover:scale-105 duration-200"
              >
                <Users className="h-4 w-4" />
                <span>স্কোয়াড প্রিভিউ</span>
              </Link>
            </div>
          </div>

          {/* Right Column: Prominent Founder Portrait */}
          <div className="relative flex-shrink-0 group w-full lg:w-auto flex justify-center">
            <div className="absolute -inset-1 rounded-2xl bg-gradient-to-r from-amber-500/40 to-emerald-500/40 opacity-70 blur-md group-hover:opacity-100 transition duration-500" />
            <div className="relative rounded-2xl overflow-hidden border-2 border-amber-400/60 shadow-[0_0_30px_rgba(245,158,11,0.3)] bg-black/80 max-w-sm sm:max-w-md w-full">
              <img
                src="/blundersliga-founder.jpg"
                alt="Founder of Blundersliga"
                className="w-full h-52 sm:h-64 object-cover object-[75%_20%] group-hover:scale-105 transition duration-500"
              />
              <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/95 via-black/60 to-transparent p-3 pt-6 text-center">
                <p className="text-xs font-bold tracking-widest text-amber-300 uppercase drop-shadow-[0_0_8px_rgba(245,158,11,0.6)]">Founder of Blundersliga</p>
                <p className="text-[10px] text-amber-100/80 tracking-wider">Honour &bull; Vision &bull; Legacy</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Upload & Preview Section (Admin Only) */}
      {authChecked && !isAdmin ? (
        <section className="rounded-3xl border border-indigo-500/30 bg-[#0b1320]/85 p-6 sm:p-8 text-center space-y-4 backdrop-blur-xl shadow-xl">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/20 border border-indigo-400/40 text-indigo-300">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg sm:text-xl font-extrabold text-white">
              অ্যাডমিন প্যানেল — স্ক্রিনশট আপলোড সংরক্ষিত
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 max-w-lg mx-auto">
              অংশগ্রহণকারীরা (Viewers) পয়েন্ট টেবিল, ফিক্সচার, রোডম্যাপ এবং স্কোয়াড দেখতে পারবেন। নতুন ম্যাচের স্ক্রিনশট আপলোড করতে অ্যাডমিন লগইন করুন।
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => setShowAuthModal(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-blue-600 hover:from-indigo-400 hover:to-blue-500 px-5 py-2.5 text-sm font-bold text-white transition cursor-pointer shadow-lg shadow-indigo-500/25"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>অ্যাডমিন লগইন করুন</span>
            </button>
            <Link
              href="/table"
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-5 py-2.5 text-sm font-bold text-emerald-300 transition"
            >
              <Table2 className="h-4 w-4" />
              <span>পয়েন্ট টেবিল দেখুন</span>
            </Link>
          </div>
        </section>
      ) : isAdmin ? (
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left: Upload Interface */}
        <div className="lg:col-span-7 space-y-5">
          <div className="rounded-3xl border border-emerald-500/20 bg-[#08150f]/80 p-6 sm:p-7 shadow-2xl backdrop-blur-xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-400 text-xs font-black">1</span>
                  Upload Football Screenshot(s)
                </h2>
                <p className="text-xs text-emerald-200/65 pl-8">
                  Select 1 or multiple JPG, JPEG, PNG, WebP images (max 10MB each)
                </p>
              </div>

              {/* Sample PNG Generators for instant testing */}
              <div className="flex flex-wrap items-center gap-1.5 pl-8 sm:pl-0">
                <button
                  type="button"
                  onClick={() => handleLoadSampleScreenshot("table")}
                  className="rounded-xl border border-emerald-500/30 bg-emerald-950/60 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 hover:border-emerald-400 transition cursor-pointer shadow-sm"
                >
                  + Sample Table PNG
                </button>
                <button
                  type="button"
                  onClick={() => handleLoadSampleScreenshot("match")}
                  className="rounded-xl border border-emerald-500/30 bg-emerald-950/60 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 hover:border-emerald-400 transition cursor-pointer shadow-sm"
                >
                  + Sample Match PNG
                </button>
              </div>
            </div>

            {/* Drag & Drop Zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                handleFilesSelection(e.dataTransfer.files);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`group relative flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition-all duration-300 ${
                isDragging
                  ? "border-emerald-400 bg-emerald-500/20 shadow-[0_0_30px_rgba(16,185,129,0.3)] scale-[1.01]"
                  : selectedItems.length > 0
                  ? "border-emerald-500/60 bg-emerald-950/40 shadow-inner"
                  : "border-emerald-500/30 bg-[#050e09]/90 hover:border-emerald-400/60 hover:bg-emerald-950/30 hover:shadow-[0_0_25px_rgba(16,185,129,0.15)]"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  handleFilesSelection(e.target.files);
                  e.target.value = "";
                }}
              />

              <div className="mb-3.5 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500/20 to-teal-500/10 border border-emerald-400/40 text-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.25)] group-hover:scale-110 group-hover:border-emerald-300 transition duration-300">
                <Upload className="h-7 w-7 drop-shadow-[0_0_8px_rgba(16,185,129,0.6)]" />
              </div>

              {selectedItems.length > 0 ? (
                <div className="space-y-1">
                  <p className="text-sm font-bold text-emerald-300 drop-shadow-[0_0_8px_rgba(52,211,153,0.4)]">
                    {selectedItems.length} screenshot(s) selected for extraction
                  </p>
                  <p className="text-xs text-emerald-200/60">
                    Click or drop additional screenshots to add more to this batch
                  </p>
                </div>
              ) : (
                <div className="space-y-1">
                  <p className="text-sm font-bold text-white">
                    Click to select one or multiple screenshots, or drag &amp; drop here
                  </p>
                  <p className="text-xs text-emerald-200/60">
                    Supports eFootball / EA FC Match Results, Scoreboards, and Full Points Tables
                  </p>
                </div>
              )}
            </div>

            {/* Error Alert */}
            {errorMsg && (
              <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-950/40 p-3.5 text-xs sm:text-sm text-rose-200">
                <AlertCircle className="h-5 w-5 shrink-0 text-rose-400" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Success Alert */}
            {successMsg && (
              <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-950/50 p-3.5 text-xs sm:text-sm text-emerald-200">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                <span>{successMsg}</span>
              </div>
            )}

            {/* Submit Button */}
            <div className="mt-5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-emerald-200/65">
                <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                <span>
                  Review &amp; edit every extracted screenshot before updating the table.
                </span>
              </div>

              <button
                type="button"
                disabled={selectedItems.length === 0 || isExtracting}
                onClick={handleUploadAndExtract}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-6 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                {isExtracting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>
                      Extracting {selectedItems.length} Screenshot(s)...
                    </span>
                  </>
                ) : (
                  <>
                    <span>
                      Extract Data &amp; Review
                      {selectedItems.length > 1
                        ? ` (${selectedItems.length})`
                        : ""}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </div>
          </div>

          {/* How It Works Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-emerald-900/60 bg-[#0b1b14]/70 p-4">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                Option A: Match Result Screenshot(s)
              </p>
              <p className="mt-1 text-xs leading-relaxed text-emerald-100/75">
                Upload 1 or multiple match results at once. Extracts teams &amp; scores, lets you review each match, and updates Played, W/D/L, GF, GA, GD, and Points while blocking duplicates.
              </p>
            </div>
            <div className="rounded-2xl border border-emerald-900/60 bg-[#0b1b14]/70 p-4">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                Option B: Points Table Screenshot
              </p>
              <p className="mt-1 text-xs leading-relaxed text-emerald-100/75">
                Extracts team names and displayed statistics (P, W, D, L, GF, GA, GD, Pts) to initialize the table without inventing missing match results.
              </p>
            </div>
          </div>
        </div>

        {/* Right: Live Screenshot Preview Panel */}
        <div className="lg:col-span-5">
          <div className="flex h-full flex-col rounded-2xl border border-emerald-800/60 bg-[#0b1b14]/90 p-6 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <FileImage className="h-4 w-4 text-emerald-400" />
                <span>
                  Screenshot Preview{" "}
                  {selectedItems.length > 0 ? `(${selectedItems.length})` : ""}
                </span>
              </h2>
              {selectedItems.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="text-xs text-rose-300 hover:text-rose-200 underline cursor-pointer"
                >
                  Clear all
                </button>
              )}
            </div>

            <div className="flex flex-1 items-center justify-center overflow-hidden rounded-xl border border-emerald-900/70 bg-[#060f0b] p-3 min-h-[240px]">
              {selectedItems.length > 0 ? (
                <div className="grid w-full grid-cols-1 gap-3 max-h-80 overflow-y-auto p-1 sm:grid-cols-2">
                  {selectedItems.map((item, idx) => (
                    <div
                      key={`${item.file.name}-${idx}`}
                      className="relative group rounded-lg border border-emerald-800/70 bg-[#0b1b14] p-2 flex flex-col items-center"
                    >
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(idx)}
                        className="absolute right-1.5 top-1.5 rounded-full bg-slate-950/80 p-1 text-rose-300 hover:bg-rose-600 hover:text-white transition cursor-pointer"
                        title="Remove screenshot"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.previewUrl}
                        alt={item.file.name}
                        className="h-28 w-full rounded object-contain bg-black/40"
                      />
                      <p className="mt-1.5 w-full truncate text-center text-[11px] font-medium text-emerald-100">
                        {item.file.name}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center text-center p-6 text-emerald-200/45">
                  <ImageIcon className="h-10 w-10 mb-2 opacity-60" />
                  <p className="text-xs font-medium">
                    No screenshots selected yet
                  </p>
                  <p className="mt-1 text-[11px] text-emerald-200/35">
                    Select one or multiple images to preview them here.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      ) : null}

      <AdminAuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        onSuccess={() => {
          setIsAdmin(true);
          window.location.reload();
        }}
      />

      {/* Current Standings Preview Section */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-bold text-white">
              Current Points Table
            </h2>
            <p className="text-xs text-emerald-200/60">
              {storageMode === "supabase"
                ? "Connected to Supabase PostgreSQL & Storage"
                : "Persisted on Server Database (Configure .env.local to connect Supabase Cloud)"}
            </p>
          </div>
          <Link
            href="/table"
            className="text-xs font-semibold text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-1"
          >
            <span>Open Full Points Table Page</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {isLoadingTable ? (
          <div className="flex items-center justify-center rounded-2xl border border-emerald-900/60 bg-[#0b1b14]/70 p-10 text-sm text-emerald-200/70">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-400" />
            <span>Loading points table...</span>
          </div>
        ) : (
          <StandingsTable standings={standings} compact />
        )}
      </section>
    </div>
  );
}
