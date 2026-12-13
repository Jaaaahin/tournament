"use client";

import { normalizeTeamName } from "@/lib/table-engine";
import type { TeamLogoMap } from "@/lib/types";

const FALLBACK_GRADIENTS = [
  ["#10b981", "#065f46"],
  ["#3b82f6", "#1e3a8a"],
  ["#f59e0b", "#92400e"],
  ["#ef4444", "#7f1d1d"],
  ["#8b5cf6", "#4c1d95"],
  ["#ec4899", "#831843"],
  ["#14b8a6", "#134e4a"],
  ["#f97316", "#7c2d12"],
  ["#06b6d4", "#164e63"],
  ["#84cc16", "#365314"],
];

function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    hash = (hash * 31 + value.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

function getInitials(team: string): string {
  const words = team.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function getTeamLogoUrl(
  teamLogos: TeamLogoMap | undefined,
  team: string
): string | undefined {
  if (!teamLogos) return undefined;
  return teamLogos[normalizeTeamName(team)];
}

interface TeamLogoProps {
  team: string;
  logoUrl?: string | null;
  size?: number;
  className?: string;
}

/**
 * Displays a team's badge. Falls back to a stylish colored initials badge
 * when no logo has been captured from a screenshot or uploaded yet.
 */
export function TeamLogo({ team, logoUrl, size = 32, className = "" }: TeamLogoProps) {
  const dimension = { width: size, height: size };

  if (logoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={logoUrl}
        alt={`${team} logo`}
        style={dimension}
        className={`shrink-0 rounded-lg object-cover ring-1 ring-white/15 shadow-md shadow-black/40 bg-slate-900 ${className}`}
      />
    );
  }

  const [from, to] =
    FALLBACK_GRADIENTS[hashString(normalizeTeamName(team) || team) % FALLBACK_GRADIENTS.length];

  return (
    <span
      aria-label={`${team} logo`}
      style={{
        ...dimension,
        background: `linear-gradient(135deg, ${from}, ${to})`,
        fontSize: Math.max(9, Math.round(size * 0.38)),
      }}
      className={`inline-flex shrink-0 items-center justify-center rounded-lg font-extrabold tracking-tight text-white ring-1 ring-white/15 shadow-md shadow-black/40 ${className}`}
    >
      {getInitials(team)}
    </span>
  );
}
