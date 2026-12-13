"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import {
  Camera,
  Check,
  Pencil,
  Trash2,
  X,
  Users,
  Shield,
  CheckCircle2,
  LayoutGrid,
  Table as TableIcon,
  Crown,
  Copy,
} from "lucide-react";
import { TeamStanding, TeamLogoMap } from "@/lib/types";
import { TeamLogo, getTeamLogoUrl } from "@/components/TeamLogo";
import { fileToLogoDataUrl } from "@/lib/client-image";

export interface EditTeamPayload {
  originalTeamNormalized: string;
  team: string;
  W: number;
  D: number;
  L: number;
  GF: number;
  GA: number;
}

interface StandingsTableProps {
  standings: TeamStanding[];
  compact?: boolean;
  teamLogos?: TeamLogoMap;
  allMatchesFinished?: boolean;
  showQualificationStatus?: boolean;
  onEditTeam?: (payload: EditTeamPayload) => Promise<void> | void;
  onDeleteTeam?: (team: string) => void;
  onUploadLogo?: (team: string, logoDataUrl: string) => Promise<void>;
}

export function StandingsTable({
  standings,
  compact = false,
  teamLogos,
  allMatchesFinished = false,
  showQualificationStatus = false,
  onEditTeam,
  onDeleteTeam,
  onUploadLogo,
}: StandingsTableProps) {
  const [editingTeamKey, setEditingTeamKey] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [uploadingLogoForTeam, setUploadingLogoForTeam] = useState<string | null>(null);
  const [mobileViewMode, setMobileViewMode] = useState<"cards" | "table">("cards");
  const [copiedTable, setCopiedTable] = useState(false);

  function handleCopyStandingsForChat() {
    const header = "🏆 *BLUNDERSLIGA POINTS TABLE*\n";
    const rows = standings.map(
      (r) =>
        `${r.pos <= 4 ? "🟢" : "⚪"} ${r.pos}. *${r.team}* — *${r.Pts} pts* (P:${r.P} W:${r.W} D:${r.D} L:${r.L} GD:${r.GD >= 0 ? `+${r.GD}` : r.GD})`
    );
    const text = `${header}\n${rows.join("\n")}\n\n🔗 https://football-points-table-tracker.vercel.app/table`;
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedTable(true);
      setTimeout(() => setCopiedTable(false), 2000);
    });
  }

  const [editForm, setEditForm] = useState<{
    team: string;
    W: number;
    D: number;
    L: number;
    GF: number;
    GA: number;
  }>({
    team: "",
    W: 0,
    D: 0,
    L: 0,
    GF: 0,
    GA: 0,
  });

  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadTargetTeamRef = useRef<string>("");

  if (standings.length === 0) {
    return (
      <div className="rounded-3xl border border-emerald-900/60 bg-[#0b1b14]/80 p-10 text-center space-y-2">
        <Shield className="h-10 w-10 text-emerald-400/50 mx-auto" />
        <p className="text-base font-bold text-white">
          পয়েন্ট টেবিলে এখনও কোনো দল নেই
        </p>
        <p className="text-xs sm:text-sm text-emerald-200/60 max-w-sm mx-auto">
          ম্যাচ রেজাল্ট অথবা পয়েন্ট টেবিল স্ক্রিনশট আপলোড করে টেবিল তৈরি করুন।
        </p>
      </div>
    );
  }

  function startEditRow(row: TeamStanding) {
    const key = row.teamNormalized || row.team;
    setEditingTeamKey(key);
    setEditForm({
      team: row.team,
      W: row.W,
      D: row.D,
      L: row.L,
      GF: row.GF,
      GA: row.GA,
    });
  }

  async function saveEditRow(originalKey: string) {
    if (!onEditTeam || !editForm.team.trim()) return;
    setSavingEdit(true);
    try {
      await onEditTeam({
        originalTeamNormalized: originalKey,
        team: editForm.team.trim(),
        W: Math.max(0, Math.trunc(Number(editForm.W) || 0)),
        D: Math.max(0, Math.trunc(Number(editForm.D) || 0)),
        L: Math.max(0, Math.trunc(Number(editForm.L) || 0)),
        GF: Math.max(0, Math.trunc(Number(editForm.GF) || 0)),
        GA: Math.max(0, Math.trunc(Number(editForm.GA) || 0)),
      });
      setEditingTeamKey(null);
    } finally {
      setSavingEdit(false);
    }
  }

  function triggerLogoUpload(teamName: string) {
    uploadTargetTeamRef.current = teamName;
    fileInputRef.current?.click();
  }

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !onUploadLogo) return;
    const team = uploadTargetTeamRef.current;
    e.target.value = "";
    setUploadingLogoForTeam(team);
    try {
      const dataUrl = await fileToLogoDataUrl(file, 128);
      await onUploadLogo(team, dataUrl);
    } catch (err) {
      console.error("Logo upload failed:", err);
    } finally {
      setUploadingLogoForTeam(null);
    }
  }

  const showActions = Boolean(onEditTeam || onDeleteTeam);
  const isFinalStatusActive = allMatchesFinished || showQualificationStatus;

  return (
    <div className="space-y-4">
      {onUploadLogo && (
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleFileSelected}
        />
      )}

      {/* ── SHARE BAR + MOBILE VIEW SWITCHER ──────── */}
      <div className="flex items-center justify-between gap-2 bg-[#0b1322]/90 px-3 py-2 rounded-2xl border border-slate-800/90 text-xs">
        <div className="flex sm:hidden items-center gap-1 bg-black/40 p-1 rounded-xl border border-slate-800">
          <button
            type="button"
            onClick={() => setMobileViewMode("cards")}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
              mobileViewMode === "cards"
                ? "bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 shadow"
                : "text-slate-300 hover:text-white"
            }`}
          >
            <LayoutGrid className="h-3 w-3" />
            <span>কার্ড</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileViewMode("table")}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
              mobileViewMode === "table"
                ? "bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 shadow"
                : "text-slate-300 hover:text-white"
            }`}
          >
            <TableIcon className="h-3 w-3" />
            <span>টেবিল</span>
          </button>
        </div>
        <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
          Top 4 Playoff Qualification Zone &bull; {standings.length} Teams
        </span>
        <button
          type="button"
          onClick={handleCopyStandingsForChat}
          className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 px-3 py-1.5 text-[11px] font-bold text-emerald-300 transition cursor-pointer"
          title="WhatsApp / Messenger গ্রুপে শেয়ার করার জন্য কপি করুন"
        >
          {copiedTable ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              <span>কপি হয়েছে!</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>টেবিল কপি / শেয়ার</span>
            </>
          )}
        </button>
      </div>

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* 1. MOBILE-OPTIMIZED CARD VIEW (Active on mobile by default)     */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <div className={`space-y-3 ${mobileViewMode === "cards" ? "block sm:hidden" : "hidden"}`}>
        {standings.map((row, idx) => {
          const rowKey = row.teamNormalized || row.team;
          const isTop4 = row.pos <= 4;
          const isLeader = row.pos === 1;
          const logoUrl = getTeamLogoUrl(teamLogos, row.team);
          const isEditing = editingTeamKey === rowKey;

          if (isEditing) {
            const liveP = editForm.W + editForm.D + editForm.L;
            const liveGD = editForm.GF - editForm.GA;
            const livePts = editForm.W * 3 + editForm.D;

            return (
              <div
                key={rowKey}
                className="rounded-2xl border-2 border-amber-400 bg-emerald-950/80 p-4 space-y-3 shadow-xl"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-amber-300">
                    #{row.pos} দল সম্পাদনা
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={savingEdit}
                      onClick={() => saveEditRow(rowKey)}
                      className="rounded-lg bg-emerald-500 p-1.5 text-slate-950 font-bold"
                    >
                      <Check className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={savingEdit}
                      onClick={() => setEditingTeamKey(null)}
                      className="rounded-lg bg-slate-800 p-1.5 text-slate-300"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <input
                  type="text"
                  value={editForm.team}
                  onChange={(e) => setEditForm((prev) => ({ ...prev, team: e.target.value }))}
                  className="w-full rounded-xl border border-emerald-500/60 bg-[#07120d] px-3 py-2 text-xs font-bold text-white outline-none"
                />

                <div className="grid grid-cols-5 gap-1.5 text-center text-xs">
                  {(["W", "D", "L", "GF", "GA"] as const).map((stat) => (
                    <div key={stat} className="space-y-1">
                      <span className="text-[10px] font-bold text-white/50">{stat}</span>
                      <input
                        type="number"
                        min={0}
                        value={editForm[stat]}
                        onChange={(e) =>
                          setEditForm((prev) => ({
                            ...prev,
                            [stat]: Math.max(0, parseInt(e.target.value || "0", 10) || 0),
                          }))
                        }
                        className="w-full rounded-lg border border-emerald-500/60 bg-[#07120d] py-1 text-center font-bold text-white outline-none"
                      />
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between pt-1 text-xs">
                  <span className="text-emerald-300">খেলা: {liveP} | GD: {liveGD}</span>
                  <span className="font-black text-amber-300">পয়েন্ট: {livePts}</span>
                </div>
              </div>
            );
          }

          const cardElement = (
            <div
              key={rowKey}
              className={`rounded-2xl p-4 transition-all duration-200 relative overflow-hidden backdrop-blur-xl ${
                isLeader
                  ? "border border-amber-500/40 bg-[#1a2034]/90 shadow-[0_10px_25px_rgba(0,0,0,0.4)]"
                  : isTop4
                  ? "border-l-4 border-l-emerald-400 border-t border-r border-b border-[#252f48]/70 bg-[#161c2e]/90 shadow-md"
                  : "border border-[#22293e]/60 bg-[#121624]/90"
              }`}
            >
              {/* Left Green / Gold Zone vertical bar accent */}
              {isLeader && (
                <div className="absolute top-0 left-0 bottom-0 w-1.5 bg-gradient-to-b from-amber-400 to-yellow-500 shadow-[0_0_8px_rgba(245,158,11,0.6)]" />
              )}

              {/* Top Row: Rank + Team + Points */}
              <div className="flex items-center justify-between gap-2 pl-1 mb-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  {/* Position Circle */}
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-lg text-xs font-bold shrink-0 ${
                      isLeader
                        ? "bg-amber-400 text-slate-950 font-black shadow-sm"
                        : isTop4
                        ? "bg-[#202c3d] text-emerald-300 border border-emerald-500/30"
                        : "bg-[#1c2235] text-slate-400 border border-[#2b354f]/50"
                    }`}
                  >
                    {row.pos}
                  </span>

                  <TeamLogo team={row.team} logoUrl={logoUrl} size={32} />

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <Link
                        href={`/squads?team=${encodeURIComponent(row.team)}`}
                        className="font-bold text-sm text-slate-100 hover:text-indigo-300 transition truncate max-w-[130px]"
                        title={row.team}
                      >
                        {row.team}
                      </Link>

                      {isLeader && (
                        <span className="text-[10px] text-amber-400 font-bold">👑</span>
                      )}
                    </div>

                    {/* Q / E / Green Zone badge */}
                    <div className="flex items-center gap-1 mt-0.5">
                      {isFinalStatusActive ? (
                        isTop4 ? (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 px-2 py-0.5 text-[9px] font-black uppercase">
                            <CheckCircle2 className="h-2.5 w-2.5" /> (Q) Qualified
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/30 px-2 py-0.5 text-[9px] font-black uppercase">
                            <X className="h-2.5 w-2.5" /> (E) Eliminated
                          </span>
                        )
                      ) : (
                        isTop4 && (
                          <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[8px] font-bold uppercase text-emerald-300">
                            Green Zone
                          </span>
                        )
                      )}
                    </div>
                  </div>
                </div>

                {/* Points Pill (Clean UI Style with vibrant high-contrast point color) */}
                <div className="shrink-0 text-right">
                  <div
                    className={`px-3 py-1 rounded-xl text-center border shadow-sm ${
                      isLeader
                        ? "bg-amber-400/15 border-amber-400/60 text-amber-300 font-black"
                        : isTop4
                        ? "bg-[#162529] border-emerald-400/50 text-emerald-400 font-extrabold"
                        : "bg-[#141a29] border-amber-500/30 text-amber-300 font-bold"
                    }`}
                  >
                    <span className="text-base leading-none block font-black text-amber-400 drop-shadow-[0_0_6px_rgba(251,191,36,0.4)]">{row.Pts}</span>
                    <span className="text-[9px] font-bold uppercase tracking-wider block text-amber-400/70">
                      PTs
                    </span>
                  </div>
                </div>
              </div>

              {/* Bottom Row: Detailed Mini Stats Pill Grid */}
              <div className="pl-1 pt-2 border-t border-white/5 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 flex-wrap text-[11px]">
                  <span className="font-semibold text-white/60">
                    P: <strong className="text-white">{row.P}</strong>
                  </span>
                  <span className="text-white/20">&bull;</span>
                  <span className="font-semibold text-emerald-400">
                    W: <strong className="text-white">{row.W}</strong>
                  </span>
                  <span className="text-white/20">&bull;</span>
                  <span className="font-semibold text-amber-400">
                    D: <strong className="text-white">{row.D}</strong>
                  </span>
                  <span className="text-white/20">&bull;</span>
                  <span className="font-semibold text-rose-400">
                    L: <strong className="text-white">{row.L}</strong>
                  </span>
                  <span className="text-white/20">&bull;</span>
                  <span className="font-semibold text-sky-400">
                    GD: <strong className="text-white">{row.GD > 0 ? `+${row.GD}` : row.GD}</strong>
                  </span>
                  <span className="text-white/20">&bull;</span>
                  <span className="text-[10px] text-white/50">
                    ({row.GF}:{row.GA})
                  </span>
                </div>

                {/* Quick Squad Link & Admin action */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <Link
                    href={`/squads?team=${encodeURIComponent(row.team)}`}
                    className="rounded-lg bg-emerald-950/80 hover:bg-emerald-800 border border-emerald-800/60 px-2 py-0.5 text-[10px] font-bold text-emerald-300 transition"
                  >
                    স্কোয়াড
                  </Link>

                  {showActions && onEditTeam && (
                    <button
                      type="button"
                      onClick={() => startEditRow(row)}
                      className="p-1 rounded-lg border border-emerald-700/60 text-emerald-300 hover:bg-emerald-800/50"
                      title="Edit"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                  )}
                  {showActions && onDeleteTeam && (
                    <button
                      type="button"
                      onClick={() => onDeleteTeam(row.team)}
                      className="p-1 rounded-lg border border-rose-800/60 text-rose-300 hover:bg-rose-900/50"
                      title="Delete"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );

          // Divider after top 4
          if (idx === 3 && standings.length > 4) {
            return (
              <div key={`mobile-cutoff-${rowKey}`} className="space-y-3">
                {cardElement}
                <div className="py-1.5 px-2 text-center">
                  <div className="flex items-center justify-center gap-2 text-[10px] font-black uppercase tracking-widest text-emerald-400">
                    <span className="h-px bg-gradient-to-r from-transparent via-emerald-500/40 to-emerald-500/10 flex-1" />
                    <span className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 shadow-sm">
                      <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                      <span>▲ TOP 4 GREEN ZONE (প্লে-অফ সীমা) ▲</span>
                    </span>
                    <span className="h-px bg-gradient-to-l from-transparent via-emerald-500/40 to-emerald-500/10 flex-1" />
                  </div>
                </div>
              </div>
            );
          }

          return cardElement;
        })}
      </div>

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* 2. FULL DESKTOP & RESPONSIVE TABLE VIEW                         */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <div
        className={`overflow-hidden rounded-3xl border border-[#232d45]/70 bg-[#151b2e]/85 backdrop-blur-2xl shadow-[0_20px_50px_rgba(0,0,0,0.65)] ${
          mobileViewMode === "cards" ? "hidden sm:block" : "block"
        }`}
      >
        {/* Clean Dashboard Header like the reference UI */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#232d45]/60 bg-[#121626]/70">
          <div className="flex items-center gap-3">
            <span className="text-base font-extrabold text-white tracking-wide">Standing</span>
            <span className="rounded-full bg-[#1e273e] border border-[#2d3a5a]/60 px-2.5 py-0.5 text-[10px] font-bold text-slate-300">
              {standings.length} Teams
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400">
              <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]" />
              Top 4 Green Zone
            </span>
          </div>
        </div>

        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#232d45]/60 bg-[#101422]/90 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <th className="py-4 pl-6 pr-2 text-center w-12 sm:w-14" title="Position">
                  Pos
                </th>
                <th className="py-4 px-3 sm:px-4 text-slate-300 font-bold">Team Name</th>
                <th className="py-4 pl-3 pr-4 text-center font-extrabold text-amber-400" title="Points">
                  <span className="inline-flex items-center justify-center gap-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse" />
                    PTs
                  </span>
                </th>
                <th className="py-4 px-3 text-center text-slate-300 font-medium" title="Won">
                  W
                </th>
                <th className="py-4 px-3 text-center text-slate-400 font-medium" title="Lost">
                  L
                </th>
                <th className="py-4 px-3 text-center text-slate-400 font-medium" title="Drawn">
                  D
                </th>
                <th className="hidden sm:table-cell py-4 px-3 text-center text-slate-400 font-medium" title="Goals For">
                  GF
                </th>
                <th className="hidden sm:table-cell py-4 px-3 text-center text-slate-400 font-medium" title="Goals Against">
                  GA
                </th>
                <th className="py-4 px-3 text-center text-slate-400 font-medium" title="Matches Played">
                  P
                </th>
                <th className="py-4 px-3 text-center text-slate-400 font-medium" title="Goal Difference">
                  GD
                </th>
                {showActions && (
                  <th className="py-4 pr-6 text-center w-20 sm:w-24 text-slate-400" title="Actions">
                    Actions
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1e263d]/60">
              {standings.map((row, idx) => {
                const rowKey = row.teamNormalized || row.team;
                const isEditing = editingTeamKey === rowKey;
                const isTop4 = row.pos <= 4;
                const isLeader = row.pos === 1;
                const logoUrl = getTeamLogoUrl(teamLogos, row.team);

                if (isEditing) {
                  const liveP = editForm.W + editForm.D + editForm.L;
                  const liveGD = editForm.GF - editForm.GA;
                  const livePts = editForm.W * 3 + editForm.D;

                  return (
                    <tr key={rowKey} className="bg-[#1a2135] border-l-4 border-l-indigo-500">
                      <td className="py-3 pl-6 pr-2 text-center font-bold text-indigo-300">
                        {row.pos}
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2">
                          <TeamLogo team={editForm.team || row.team} logoUrl={logoUrl} size={32} />
                          <input
                            type="text"
                            value={editForm.team}
                            onChange={(e) =>
                              setEditForm((prev) => ({
                                ...prev,
                                team: e.target.value,
                              }))
                            }
                            className="w-full min-w-[110px] rounded-xl border border-[#3b476b] bg-[#111624] px-2.5 py-1 text-xs font-semibold text-white outline-none"
                          />
                        </div>
                      </td>
                      <td className="py-3 pl-3 pr-4 text-center text-xs font-black text-white">
                        {livePts}
                      </td>
                      {(["W", "D", "L"] as const).map((stat) => (
                        <td key={stat} className="py-3 px-1 text-center">
                          <input
                            type="number"
                            min={0}
                            value={editForm[stat]}
                            onChange={(e) =>
                              setEditForm((prev) => ({
                                ...prev,
                                [stat]: Math.max(0, parseInt(e.target.value || "0", 10) || 0),
                              }))
                            }
                            className="w-10 rounded-xl border border-[#3b476b] bg-[#111624] py-1 text-center text-xs font-bold text-white outline-none"
                          />
                        </td>
                      ))}
                      {(["GF", "GA"] as const).map((stat) => (
                        <td key={stat} className="hidden sm:table-cell py-3 px-1 text-center">
                          <input
                            type="number"
                            min={0}
                            value={editForm[stat]}
                            onChange={(e) =>
                              setEditForm((prev) => ({
                                ...prev,
                                [stat]: Math.max(0, parseInt(e.target.value || "0", 10) || 0),
                              }))
                            }
                            className="w-10 rounded-xl border border-[#3b476b] bg-[#111624] py-1 text-center text-xs font-bold text-white outline-none"
                          />
                        </td>
                      ))}
                      <td className="py-3 px-2 text-center text-xs font-medium text-slate-300">
                        {liveP}
                      </td>
                      <td className="py-3 px-2 text-center text-xs font-semibold text-slate-300">
                        {liveGD > 0 ? `+${liveGD}` : liveGD}
                      </td>
                      <td className="py-3 pr-6 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            disabled={savingEdit}
                            onClick={() => saveEditRow(rowKey)}
                            className="rounded-lg bg-emerald-500 p-1 text-slate-950"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={savingEdit}
                            onClick={() => setEditingTeamKey(null)}
                            className="rounded-lg bg-slate-800 p-1 text-slate-300"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                }

                const gdFormatted = row.GD > 0 ? `+${row.GD}` : `${row.GD}`;

                const rowElement = (
                  <tr
                    key={rowKey}
                    className={`transition-all duration-150 hover:bg-[#1f273d]/70 group ${
                      isTop4
                        ? "border-l-4 border-l-emerald-400 bg-[#182136]/50"
                        : "border-l-4 border-l-transparent bg-transparent"
                    }`}
                  >
                    {/* Position */}
                    <td className="py-4 pl-6 pr-2 text-center">
                      <span
                        className={`inline-flex h-6 w-6 items-center justify-center rounded-lg text-xs font-bold ${
                          isLeader
                            ? "bg-amber-400 text-slate-950 shadow-[0_0_10px_rgba(245,158,11,0.5)] font-black"
                            : isTop4
                            ? "bg-[#1f2f3d] text-emerald-300 border border-emerald-500/30"
                            : "text-slate-400 font-medium"
                        }`}
                      >
                        {row.pos}
                      </span>
                    </td>

                    {/* Team Name & Logo */}
                    <td className="py-4 px-3 sm:px-4 font-semibold text-white whitespace-nowrap">
                      <div className="flex items-center gap-3">
                        <TeamLogo team={row.team} logoUrl={logoUrl} size={32} />

                        <div className="flex items-center gap-2 flex-wrap">
                          <Link
                            href={`/squads?team=${encodeURIComponent(row.team)}`}
                            className="font-bold text-sm text-slate-100 hover:text-indigo-300 transition"
                            title={`View ${row.team} squad`}
                          >
                            {row.team}
                          </Link>

                          {/* (Q) / (E) Badge */}
                          {isFinalStatusActive ? (
                            isTop4 ? (
                              <span
                                className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 px-2 py-0.2 text-[9px] font-black uppercase tracking-wider"
                                title="Qualified for Semi-Finals / Playoffs"
                              >
                                <CheckCircle2 className="h-2.5 w-2.5" /> (Q)
                              </span>
                            ) : (
                              <span
                                className="inline-flex items-center gap-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/30 px-2 py-0.2 text-[9px] font-black uppercase tracking-wider"
                                title="Eliminated"
                              >
                                <X className="h-2.5 w-2.5" /> (E)
                              </span>
                            )
                          ) : (
                            isTop4 && (
                              <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.2 text-[8px] font-black uppercase text-emerald-300">
                                Green Zone
                              </span>
                            )
                          )}

                          {isLeader && !compact && (
                            <span className="hidden sm:inline-flex rounded-full bg-amber-400/20 border border-amber-400/40 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-amber-300">
                              Leader 👑
                            </span>
                          )}

                          <Link
                            href={`/squads?team=${encodeURIComponent(row.team)}`}
                            className="ml-0.5 inline-flex items-center gap-0.5 rounded-lg bg-[#20293f] hover:bg-[#2c3856] border border-[#2d3a5a]/60 px-1.5 py-0.5 text-[9px] font-medium text-slate-300 transition"
                            title="স্কোয়াড দেখুন"
                          >
                            <Users className="h-2.5 w-2.5" />
                            <span className="hidden sm:inline">স্কোয়াড</span>
                          </Link>

                          {onEditTeam && onUploadLogo && (
                            <button
                              type="button"
                              disabled={uploadingLogoForTeam === row.team}
                              onClick={() => triggerLogoUpload(row.team)}
                              className="ml-0.5 inline-flex items-center justify-center rounded-lg border border-[#2d3a5a]/60 bg-[#20293f] p-1 text-slate-300 hover:bg-[#2c3856] transition cursor-pointer disabled:opacity-50"
                              title={`Upload logo for "${row.team}"`}
                            >
                              <Camera className="h-2.5 w-2.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* PTs (Points - prominent in reference image, styled with bright amber/gold accent) */}
                    <td className="py-4 pl-3 pr-4 text-center">
                      <span className="inline-block rounded-lg px-2.5 py-1 text-sm font-black text-amber-400 bg-amber-400/10 border border-amber-400/25 shadow-[0_0_8px_rgba(245,158,11,0.25)]">
                        {row.Pts}
                      </span>
                    </td>

                    {/* W (Won) */}
                    <td className="py-4 px-3 text-center font-medium text-slate-200">
                      {row.W}
                    </td>

                    {/* L (Lost - comes right after W in reference image) */}
                    <td className="py-4 px-3 text-center font-medium text-slate-400">
                      {row.L}
                    </td>

                    {/* D (Drawn) */}
                    <td className="py-4 px-3 text-center font-medium text-slate-400">
                      {row.D}
                    </td>

                    {/* GF (Goals For) */}
                    <td className="hidden sm:table-cell py-4 px-3 text-center text-slate-400 font-medium">
                      {row.GF}
                    </td>

                    {/* GA (Goals Against) */}
                    <td className="hidden sm:table-cell py-4 px-3 text-center text-slate-400 font-medium">
                      {row.GA}
                    </td>

                    {/* P (Matches Played) */}
                    <td className="py-4 px-3 text-center font-medium text-slate-400">
                      {row.P}
                    </td>

                    {/* GD (Goal Difference) */}
                    <td className="py-4 px-3 text-center font-medium text-slate-400">
                      {gdFormatted}
                    </td>

                    {/* Actions */}
                    {showActions && (
                      <td className="py-4 pr-6 text-center">
                        <div className="flex items-center justify-center gap-1">
                          {onEditTeam && (
                            <button
                              type="button"
                              onClick={() => startEditRow(row)}
                              className="p-1 rounded-lg border border-[#2d3a5a]/60 bg-[#20293f] text-slate-300 hover:bg-[#2c3856] hover:text-white transition"
                              title={`Edit "${row.team}"`}
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                          )}
                          {onDeleteTeam && (
                            <button
                              type="button"
                              onClick={() => onDeleteTeam(row.team)}
                              className="p-1 rounded-lg border border-rose-800/50 bg-rose-950/40 text-rose-300 hover:bg-rose-600 hover:text-white transition"
                              title={`Delete "${row.team}"`}
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                );

                if (idx === 3 && standings.length > 4) {
                  return [
                    rowElement,
                    <tr
                      key="qualification-cutoff-divider"
                      className="bg-[#101626]/80 border-y border-emerald-500/30"
                    >
                      <td
                        colSpan={showActions ? 11 : 10}
                        className="py-2.5 px-4 text-center select-none"
                      >
                        <div className="flex items-center justify-center gap-2 text-[10px] font-black uppercase tracking-widest text-emerald-400">
                          <span className="h-px bg-gradient-to-r from-transparent via-emerald-500/40 to-emerald-500/10 flex-1" />
                          <span className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 shadow-sm">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                            <span>▲ TOP 4 GREEN ZONE (প্লে-অফ সীমা) ▲</span>
                          </span>
                          <span className="h-px bg-gradient-to-l from-transparent via-emerald-500/40 to-emerald-500/10 flex-1" />
                        </div>
                      </td>
                    </tr>,
                  ];
                }

                return rowElement;
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── QUALIFICATION & ZONE LEGEND FOOTER ─────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-2 text-xs">
        <div className="flex items-center gap-3 sm:gap-4 flex-wrap">
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-emerald-400/40 shadow-sm" />
            <span className="font-bold text-emerald-200">
              1-4 Green Zone: <span className="text-emerald-400 font-extrabold">(Q) Playoff</span>
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-700 ring-2 ring-slate-600/40" />
            <span className="font-medium text-slate-300">
              5+ Non-qualifying: <span className="text-rose-400 font-bold">(E) Eliminated</span>
            </span>
          </div>
        </div>

        {allMatchesFinished && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-3 py-1 text-[11px] font-black">
            <CheckCircle2 className="h-3.5 w-3.5" />
            টুর্নামেন্ট সমাপ্ত &bull; চূড়ান্ত ফলাফল নির্ধারিত
          </span>
        )}
      </div>
    </div>
  );
}
