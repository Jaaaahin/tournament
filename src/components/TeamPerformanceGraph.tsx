"use client";

import { useState, useMemo } from "react";
import {
  TrendingUp,
  Award,
  Flame,
  Target,
  Percent,
  Zap,
  Activity,
  Shield,
  Sparkles,
  Info,
} from "lucide-react";
import { TeamLogo, getTeamLogoUrl } from "./TeamLogo";
import { TeamLogoMap, TeamStanding } from "@/lib/types";

interface TeamPerformanceGraphProps {
  standings: TeamStanding[];
  teamLogos?: TeamLogoMap;
  selectedTeam?: string;
  onSelectTeam?: (team: string) => void;
}

export function TeamPerformanceGraph({
  standings,
  teamLogos = {},
  selectedTeam,
  onSelectTeam,
}: TeamPerformanceGraphProps) {
  const [metricView, setMetricView] = useState<"points" | "winRate" | "goals">("points");
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  // Calculate advanced performance metrics for each team
  const teamsMetrics = useMemo(() => {
    return standings.map((s) => {
      const p = s.P || 0;
      const w = s.W || 0;
      const d = s.D || 0;
      const l = s.L || 0;
      const gf = s.GF || 0;
      const ga = s.GA || 0;

      const winRatePct = p > 0 ? Math.round((w / p) * 100) : 0;
      const ppg = p > 0 ? (s.Pts / p).toFixed(2) : "0.00";
      const gfPerMatch = p > 0 ? (gf / p).toFixed(1) : "0.0";
      const gaPerMatch = p > 0 ? (ga / p).toFixed(1) : "0.0";

      return {
        ...s,
        winRatePct,
        ppg: parseFloat(ppg),
        gfPerMatch: parseFloat(gfPerMatch),
        gaPerMatch: parseFloat(gaPerMatch),
      };
    });
  }, [standings]);

  // Order teams: maintain natural table standings order (Rank 1 to Last) so each team has its own distinct points level like cricket worms
  const sortedForOgive = useMemo(() => {
    return [...teamsMetrics].sort((a, b) => a.pos - b.pos);
  }, [teamsMetrics]);

  // Data mapping for Worm / Trajectory Point Curve
  const ogiveData = useMemo(() => {
    const totalCount = sortedForOgive.length;

    return sortedForOgive.map((team, index) => {
      let rawVal = team.Pts;
      if (metricView === "winRate") rawVal = team.winRatePct;
      if (metricView === "goals") rawVal = team.GF;

      // Percentile rank (0 to 100%)
      const percentile = Math.round(((totalCount - index) / totalCount) * 100);

      return {
        ...team,
        rawVal,
        percentile,
        index,
      };
    });
  }, [sortedForOgive, metricView]);

  // Selected team's detailed metric
  const focusedTeam = useMemo(() => {
    if (hoveredIndex !== null && ogiveData[hoveredIndex]) {
      return ogiveData[hoveredIndex];
    }
    if (selectedTeam) {
      const found = ogiveData.find(
        (t) => t.team.toLowerCase() === selectedTeam.toLowerCase()
      );
      if (found) return found;
    }
    // Default to the rank 1 team
    return ogiveData[0] || null;
  }, [ogiveData, selectedTeam, hoveredIndex]);

  if (standings.length === 0) return null;

  // SVG Coordinates setup (w: 800, h: 320, padding: 50)
  const svgWidth = 800;
  const svgHeight = 320;
  const padLeft = 60;
  const padRight = 50;
  const padTop = 30;
  const padBottom = 60;

  const innerWidth = svgWidth - padLeft - padRight;
  const innerHeight = svgHeight - padTop - padBottom;

  const maxVal = Math.max(1, ...ogiveData.map((d) => d.rawVal));
  const minVal = Math.min(...ogiveData.map((d) => d.rawVal));

  // Plot points (X: Team rank / progression, Y: Value / Cumulative strength)
  const points = ogiveData.map((d, i) => {
    const x =
      ogiveData.length > 1
        ? padLeft + (i / (ogiveData.length - 1)) * innerWidth
        : padLeft + innerWidth / 2;
    const yRange = maxVal - minVal || 1;
    const y = padTop + innerHeight - ((d.rawVal - minVal) / yRange) * innerHeight;
    return { x, y, ...d };
  });

// Construct smooth SVG curve (Bézier / Catmull-Rom or cubic path)
  const pathData = points.reduce((acc, curr, i, arr) => {
    if (i === 0) return `M ${curr.x} ${curr.y}`;
    const prev = arr[i - 1];
    const cpX1 = prev.x + (curr.x - prev.x) / 2;
    const cpY1 = prev.y;
    const cpX2 = prev.x + (curr.x - prev.x) / 2;
    const cpY2 = curr.y;
    return `${acc} C ${cpX1} ${cpY1}, ${cpX2} ${cpY2}, ${curr.x} ${curr.y}`;
  }, "");

  // Area under the trajectory curve
  const areaData =
    points.length > 0
      ? `${pathData} L ${points[points.length - 1].x} ${padTop + innerHeight} L ${
          points[0].x
        } ${padTop + innerHeight} Z`
      : "";

  return (
    <div
      className="rounded-3xl border border-[#242f4b]/80 shadow-[0_20px_50px_rgba(0,0,0,0.65)] p-6 sm:p-7 relative overflow-hidden backdrop-blur-2xl"
      style={{
        background: "linear-gradient(145deg, #121727 0%, #161c2e 60%, #0d121e 100%)",
      }}
    >
      {/* Decorative top accent */}
      <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-emerald-500 via-teal-400 to-indigo-500" />

      {/* Header section with view switchers */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#232d45]/70 pb-5">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-teal-400 text-slate-950 font-black shadow-lg shadow-indigo-500/25">
            <Activity className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <p className="text-[10px] font-black tracking-widest text-indigo-400 uppercase">
                League Standings &bull; Team Form Trajectory
              </p>
              <span className="rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.2 text-[9px] font-bold">
                দলের পয়েন্ট ও পারফরম্যান্স কার্ভ
              </span>
            </div>
            <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight">
              TEAM PERFORMANCE &amp; POINTS CURVE
            </h3>
          </div>
        </div>

        {/* Metric Switchers */}
        <div className="flex items-center gap-1 rounded-2xl bg-[#0f1422] p-1 border border-[#27324c] self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setMetricView("points")}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
              metricView === "points"
                ? "bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 shadow"
                : "text-slate-400 hover:text-white"
            }`}
          >
            পয়েন্টস কার্ভ
          </button>
          <button
            type="button"
            onClick={() => setMetricView("winRate")}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
              metricView === "winRate"
                ? "bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 shadow"
                : "text-slate-400 hover:text-white"
            }`}
          >
            উইন রেট %
          </button>
          <button
            type="button"
            onClick={() => setMetricView("goals")}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
              metricView === "goals"
                ? "bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 shadow"
                : "text-slate-400 hover:text-white"
            }`}
          >
            গোল স্কোরিং
          </button>
        </div>
      </div>

      {/* Main Ogive Interactive Curve Container */}
      <div className="pt-6 space-y-6">
        {/* Interactive SVG Canvas */}
        <div className="relative w-full overflow-x-auto scrollbar-thin rounded-2xl border border-[#222c44]/80 bg-[#0f1422]/90 p-2 sm:p-4">
          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className="w-full min-w-[650px] h-auto select-none overflow-visible"
          >
            <defs>
              {/* Gradient for area fill under the Ogive curve */}
              <linearGradient id="ogiveAreaGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.38" />
                <stop offset="45%" stopColor="#10b981" stopOpacity="0.20" />
                <stop offset="85%" stopColor="#06b6d4" stopOpacity="0.05" />
                <stop offset="100%" stopColor="#06b6d4" stopOpacity="0" />
              </linearGradient>

              {/* Gradient for the Ogive line stroke */}
              <linearGradient id="ogiveLineGradient" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#38bdf8" />
                <stop offset="40%" stopColor="#10b981" />
                <stop offset="80%" stopColor="#fbbf24" />
                <stop offset="100%" stopColor="#f59e0b" />
              </linearGradient>

              {/* Glow filter */}
              <filter id="ogiveGlow" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="3.5" result="blur" />
                <feComposite in="SourceGraphic" in2="blur" operator="over" />
              </filter>
            </defs>

            {/* Horizontal Grid lines */}
            {[0, 0.25, 0.5, 0.75, 1].map((pct, i) => {
              const y = padTop + innerHeight * (1 - pct);
              const val = Math.round(minVal + pct * (maxVal - minVal));
              return (
                <g key={i}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={svgWidth - padRight}
                    y2={y}
                    stroke="rgba(255, 255, 255, 0.08)"
                    strokeDasharray="4 4"
                    strokeWidth="1"
                  />
                  <text
                    x={padLeft - 12}
                    y={y + 4}
                    fill="rgba(255, 255, 255, 0.45)"
                    fontSize="10"
                    fontWeight="bold"
                    textAnchor="end"
                  >
                    {val}
                    {metricView === "winRate" ? "%" : ""}
                  </text>
                </g>
              );
            })}

            {/* Y-Axis Label */}
            <text
              x={14}
              y={padTop + innerHeight / 2}
              fill="rgba(255, 255, 255, 0.4)"
              fontSize="9"
              fontWeight="bold"
              transform={`rotate(-90 14 ${padTop + innerHeight / 2})`}
              textAnchor="middle"
              letterSpacing="1"
            >
              {metricView === "points"
                ? "POINTS (মান)"
                : metricView === "winRate"
                ? "WIN RATE % (মান)"
                : "GOALS (গোল)"}
            </text>

            {/* Filled Area under Ogive curve */}
            <path d={areaData} fill="url(#ogiveAreaGradient)" />

            {/* Main Ogive Smooth Curve */}
            <path
              d={pathData}
              fill="none"
              stroke="url(#ogiveLineGradient)"
              strokeWidth="4"
              strokeLinecap="round"
              filter="url(#ogiveGlow)"
            />

            {/* Interactive Points on Ogive curve */}
            {points.map((pt, i) => {
              const isHovered = hoveredIndex === i;
              const isSelected = focusedTeam?.team === pt.team;

              return (
                <g
                  key={pt.team}
                  className="cursor-pointer transition-all"
                  onMouseEnter={() => setHoveredIndex(i)}
                  onMouseLeave={() => setHoveredIndex(null)}
                  onClick={() => onSelectTeam?.(pt.team)}
                >
                  {/* Vertical connecting guideline on hover */}
                  {(isHovered || isSelected) && (
                    <line
                      x1={pt.x}
                      y1={padTop}
                      x2={pt.x}
                      y2={padTop + innerHeight}
                      stroke="rgba(251, 191, 36, 0.75)"
                      strokeWidth="1.5"
                      strokeDasharray="3 3"
                    />
                  )}

                  {/* Outer circle glow pulse */}
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isSelected || isHovered ? "12" : "7"}
                    fill={isHovered || isSelected ? "#fbbf24" : "#f59e0b"}
                    fillOpacity={isHovered || isSelected ? "0.45" : "0.22"}
                    className="transition-all duration-200"
                  />

                  {/* Inner data node circle */}
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isSelected || isHovered ? "6" : "4.5"}
                    fill={isSelected || isHovered ? "#ffffff" : "#f59e0b"}
                    stroke={isSelected || isHovered ? "#f59e0b" : "#0f172a"}
                    strokeWidth={isSelected || isHovered ? "2.5" : "2"}
                    className="transition-all duration-200"
                  />

                  {/* Top value toolip pill on hover / selection */}
                  {(isHovered || isSelected) && (
                    <g transform={`translate(${pt.x}, ${Math.max(16, pt.y - 18)})`}>
                      <rect
                        x="-30"
                        y="-16"
                        width="60"
                        height="20"
                        rx="6"
                        fill="#0b0f19"
                        stroke="#f59e0b"
                        strokeWidth="1.5"
                      />
                      <text
                        x="0"
                        y="-3"
                        fill="#fbbf24"
                        fontSize="10"
                        fontWeight="900"
                        textAnchor="middle"
                      >
                        {pt.rawVal}
                        {metricView === "winRate" ? "%" : " Pts"}
                      </text>
                    </g>
                  )}

                  {/* X-axis Team Label */}
                  <text
                    x={pt.x}
                    y={padTop + innerHeight + 20}
                    fill={isHovered || isSelected ? "#34d399" : "rgba(255, 255, 255, 0.7)"}
                    fontSize="9.5"
                    fontWeight={isHovered || isSelected ? "bold" : "normal"}
                    textAnchor="end"
                    transform={`rotate(-40 ${pt.x} ${padTop + innerHeight + 20})`}
                  >
                    {pt.team.length > 12 ? `${pt.team.slice(0, 11)}..` : pt.team}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Ogive Metrics & Explanatory Summary Bar */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Active Highlighted Team Card */}
          {focusedTeam && (
            <div className="md:col-span-2 rounded-2xl border border-[#2a3754] bg-[#121829]/90 p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <TeamLogo
                  team={focusedTeam.team}
                  logoUrl={getTeamLogoUrl(teamLogos, focusedTeam.team)}
                  size={44}
                  className="shrink-0 drop-shadow-md"
                />
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-base font-extrabold text-white">
                      {focusedTeam.team}
                    </h4>
                    <span className="rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/40 px-2 py-0.5 text-[10px] font-bold">
                      র‍্যাঙ্ক #{focusedTeam.pos}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">
                    ওজাইভ পার্সেন্টাইল:{" "}
                    <strong className="text-emerald-300 font-bold">
                      Top {100 - (focusedTeam.percentile || 0)}%
                    </strong>{" "}
                    of the tournament
                  </p>
                </div>
              </div>

              {/* Stat Badges */}
              <div className="flex items-center gap-2.5 shrink-0">
                <div className="rounded-xl border border-[#273552] bg-[#0c1220] px-3.5 py-1.5 text-center">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">
                    পয়েন্ট
                  </span>
                  <span className="text-base font-black text-amber-300">
                    {focusedTeam.Pts}
                  </span>
                </div>
                <div className="rounded-xl border border-[#273552] bg-[#0c1220] px-3.5 py-1.5 text-center">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">
                    জয় %
                  </span>
                  <span className="text-base font-black text-emerald-400">
                    {focusedTeam.winRatePct}%
                  </span>
                </div>
                <div className="rounded-xl border border-[#273552] bg-[#0c1220] px-3.5 py-1.5 text-center">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">
                    গোল
                  </span>
                  <span className="text-base font-black text-sky-400">
                    {focusedTeam.GF}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Football Performance Trajectory Explanation Card */}
          <div className="rounded-2xl border border-indigo-500/25 bg-indigo-950/20 p-4 flex items-start gap-3 text-xs text-slate-300">
            <Info className="h-5 w-5 text-indigo-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-white mb-1">ফুটবল লীগ পারফরম্যান্স কার্ভ কী?</p>
              <p className="leading-relaxed text-[11px] text-slate-300">
                লীগ টেবিলে প্রতিটি দলের অবস্থান ও সংগৃহীত পয়েন্টের গতিপ্রকৃতি (Trajectory) বক্ররেখায় প্রদর্শিত হচ্ছে। এর মাধ্যমে শীর্ষ দলগুলোর সাথে অন্যদের পয়েন্ট ব্যবধান ও শক্তির তুলনা সরাসরি দেখা যায়।
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
