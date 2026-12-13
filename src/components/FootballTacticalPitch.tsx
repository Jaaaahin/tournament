"use client";

import { useState } from "react";
import { Star, Shield, Award } from "lucide-react";
import { PlayerPosition, SquadPlayer } from "@/lib/types";
import { getPositionBadgeColor } from "@/lib/formation-presets";

interface FootballTacticalPitchProps {
  players: SquadPlayer[];
  formation: string;
  onSelectPlayer?: (player: SquadPlayer) => void;
  selectedPlayerId?: string | null;
}

export function FootballTacticalPitch({
  players,
  formation,
  onSelectPlayer,
  selectedPlayerId,
}: FootballTacticalPitchProps) {
  const [hoveredPlayerId, setHoveredPlayerId] = useState<string | null>(null);

  const starters = players.filter((p) => p.role === "starter").slice(0, 11);

  return (
    <div className="relative w-full max-w-xl mx-auto select-none">
      {/* Formation title banner overlay */}
      <div className="absolute top-3 left-4 z-20 flex items-center gap-2">
        <span className="rounded-lg bg-black/60 backdrop-blur-md border border-amber-500/40 px-2.5 py-1 text-[11px] font-black text-amber-300 tracking-wider shadow">
          {formation}
        </span>
        <span className="rounded-lg bg-black/60 backdrop-blur-md border border-emerald-500/30 px-2 py-1 text-[10px] font-bold text-emerald-200">
          Starting XI
        </span>
      </div>

      {/* Pitch Frame & Grass Container */}
      <div
        className="relative w-full aspect-[3/4] sm:aspect-[4/5] rounded-3xl overflow-hidden shadow-2xl border-2 border-emerald-600/40"
        style={{
          background: "radial-gradient(ellipse at center, #1b5e20 0%, #0d3b13 70%, #051d08 100%)",
          boxShadow: "0 20px 50px rgba(0, 0, 0, 0.7), inset 0 0 40px rgba(0, 0, 0, 0.6)",
        }}
      >
        {/* Grass mowing stripes (alternating horizontal bands) */}
        <div className="absolute inset-0 flex flex-col pointer-events-none opacity-25">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className={`flex-1 w-full ${i % 2 === 0 ? "bg-white/5" : "bg-black/10"}`}
            />
          ))}
        </div>

        {/* Pitch Chalk Markings (Lines) */}
        <div className="absolute inset-3 sm:inset-4 border-2 border-white/40 rounded-2xl pointer-events-none">
          {/* Halfway line */}
          <div className="absolute top-1/2 left-0 right-0 h-0.5 bg-white/40 -translate-y-1/2" />

          {/* Center Circle */}
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-24 h-24 sm:w-28 sm:h-28 rounded-full border-2 border-white/40" />
          {/* Center Spot */}
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-white/70" />

          {/* Top Penalty Area (Opponent Box) */}
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-44 sm:w-52 h-20 sm:h-24 border-b-2 border-x-2 border-white/40 rounded-b-lg">
            {/* 6-yard goal area */}
            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-20 sm:w-24 h-8 sm:h-10 border-b-2 border-x-2 border-white/40" />
            {/* Penalty spot */}
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-white/60" />
          </div>
          {/* Top Penalty Arc (D-box) */}
          <div className="absolute top-20 sm:top-24 left-1/2 -translate-x-1/2 w-20 h-10 border-b-2 border-white/40 rounded-b-full" />

          {/* Bottom Penalty Area (Own Box) */}
          <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-44 sm:w-52 h-20 sm:h-24 border-t-2 border-x-2 border-white/40 rounded-t-lg">
            {/* 6-yard goal area */}
            <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-20 sm:w-24 h-8 sm:h-10 border-t-2 border-x-2 border-white/40" />
            {/* Penalty spot */}
            <div className="absolute top-3 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-white/60" />
          </div>
          {/* Bottom Penalty Arc (D-box) */}
          <div className="absolute bottom-20 sm:bottom-24 left-1/2 -translate-x-1/2 w-20 h-10 border-t-2 border-white/40 rounded-t-full" />

          {/* Corner Arcs */}
          <div className="absolute top-0 left-0 w-4 h-4 border-b-2 border-r-2 border-white/30 rounded-br-full" />
          <div className="absolute top-0 right-0 w-4 h-4 border-b-2 border-l-2 border-white/30 rounded-bl-full" />
          <div className="absolute bottom-0 left-0 w-4 h-4 border-t-2 border-r-2 border-white/30 rounded-tr-full" />
          <div className="absolute bottom-0 right-0 w-4 h-4 border-t-2 border-l-2 border-white/30 rounded-tl-full" />
        </div>

        {/* Players Placed on Pitch */}
        <div className="absolute inset-0">
          {starters.map((player) => {
            const posX = player.pitchX ?? 50;
            const posY = player.pitchY ?? 50;
            const isHovered = hoveredPlayerId === player.id;
            const isSelected = selectedPlayerId === player.id;
            const colorTheme = getPositionBadgeColor(player.position);

            return (
              <div
                key={player.id}
                onClick={() => onSelectPlayer?.(player)}
                onMouseEnter={() => setHoveredPlayerId(player.id)}
                onMouseLeave={() => setHoveredPlayerId(null)}
                style={{
                  left: `${posX}%`,
                  top: `${posY}%`,
                  transform: "translate(-50%, -50%)",
                }}
                className={`absolute z-10 flex flex-col items-center cursor-pointer group transition-all duration-200 ${
                  isSelected ? "scale-110 z-30" : isHovered ? "scale-105 z-20" : "scale-100"
                }`}
              >
                {/* Player Token (Circular badge) */}
                <div className="relative">
                  {/* Captain armband indicator */}
                  {player.isCaptain && (
                    <div
                      className="absolute -top-1.5 -left-1.5 z-20 flex h-4 w-4 items-center justify-center rounded-full bg-gradient-to-br from-amber-400 to-yellow-600 text-[9px] font-black text-slate-950 shadow-md ring-1 ring-white/60"
                      title="Captain"
                    >
                      C
                    </div>
                  )}

                  {/* Key Player star indicator */}
                  {player.isKeyPlayer && !player.isCaptain && (
                    <div
                      className="absolute -top-1.5 -left-1.5 z-20 flex h-4 w-4 items-center justify-center rounded-full bg-amber-400 text-slate-950 shadow-md ring-1 ring-white/60"
                      title="Key Player"
                    >
                      <Star className="h-2.5 w-2.5 fill-current" />
                    </div>
                  )}

                  {/* Main Player Shield / Circle */}
                  <div
                    className="flex h-9 w-9 sm:h-11 sm:w-11 items-center justify-center rounded-full shadow-lg border-2 transition-all"
                    style={{
                      backgroundColor: isSelected
                        ? "#f59e0b"
                        : isHovered
                        ? "#ffffff"
                        : "#0f172a",
                      borderColor: isSelected
                        ? "#ffffff"
                        : colorTheme.dot,
                      boxShadow: isSelected
                        ? "0 0 18px rgba(245, 158, 11, 0.8)"
                        : isHovered
                        ? `0 0 14px ${colorTheme.dot}`
                        : "0 4px 10px rgba(0,0,0,0.6)",
                    }}
                  >
                    <span
                      className={`text-xs sm:text-sm font-black transition-colors ${
                        isSelected
                          ? "text-slate-950"
                          : isHovered
                          ? "text-slate-950"
                          : "text-white"
                      }`}
                    >
                      {player.number || player.position}
                    </span>
                  </div>

                  {/* Rating Badge (Bottom Right of token) */}
                  {player.rating && (
                    <div
                      className="absolute -bottom-1 -right-1 z-20 rounded-md bg-slate-950/90 border border-white/20 px-1 py-0.2 text-[8px] sm:text-[9px] font-extrabold text-amber-300 shadow"
                    >
                      {player.rating}
                    </div>
                  )}
                </div>

                {/* Player Name and Position Bar */}
                <div className="mt-1 flex flex-col items-center max-w-[85px] sm:max-w-[100px] text-center">
                  <div
                    className={`rounded-md px-1.5 py-0.5 text-[9px] sm:text-[10px] font-black leading-none truncate max-w-full backdrop-blur-md shadow-md border ${
                      isSelected
                        ? "bg-amber-400 text-slate-950 border-amber-300"
                        : "bg-slate-950/85 text-white border-white/20"
                    }`}
                  >
                    {player.name}
                  </div>
                  <span
                    className={`mt-0.5 rounded px-1 py-0.2 text-[8px] sm:text-[9px] font-extrabold uppercase border ${colorTheme.bg} ${colorTheme.text} ${colorTheme.border}`}
                  >
                    {player.position}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
