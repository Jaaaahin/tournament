import { PlayerPosition, SquadPlayer, TeamSquad } from "./types";

export interface FormationPreset {
  id: string;
  name: string;
  description: string;
  positions: Array<{
    slot: number;
    position: PlayerPosition;
    defaultName: string;
    x: number; // 0..100
    y: number; // 0..100
  }>;
}

export const FORMATION_PRESETS: Record<string, FormationPreset> = {
  "4-3-3": {
    id: "4-3-3",
    name: "4-3-3 Attack",
    description: "Classic 4-3-3 with high wingers and balanced midfield",
    positions: [
      { slot: 1, position: "GK", defaultName: "Goalkeeper", x: 50, y: 88 },
      { slot: 2, position: "LB", defaultName: "Left Back", x: 15, y: 72 },
      { slot: 3, position: "CB", defaultName: "Center Back (L)", x: 38, y: 75 },
      { slot: 4, position: "CB", defaultName: "Center Back (R)", x: 62, y: 75 },
      { slot: 5, position: "RB", defaultName: "Right Back", x: 85, y: 72 },
      { slot: 6, position: "DMF", defaultName: "Defensive Mid", x: 50, y: 58 },
      { slot: 7, position: "CMF", defaultName: "Central Mid (L)", x: 32, y: 45 },
      { slot: 8, position: "CMF", defaultName: "Central Mid (R)", x: 68, y: 45 },
      { slot: 9, position: "LWF", defaultName: "Left Wing", x: 18, y: 22 },
      { slot: 10, position: "CF", defaultName: "Center Forward", x: 50, y: 16 },
      { slot: 11, position: "RWF", defaultName: "Right Wing", x: 82, y: 22 },
    ],
  },
  "4-2-1-3": {
    id: "4-2-1-3",
    name: "4-2-1-3 Meta",
    description: "Popular eFootball meta setup with twin pivots and AMF playmaker",
    positions: [
      { slot: 1, position: "GK", defaultName: "Goalkeeper", x: 50, y: 88 },
      { slot: 2, position: "LB", defaultName: "Left Back", x: 15, y: 72 },
      { slot: 3, position: "CB", defaultName: "Center Back (L)", x: 38, y: 75 },
      { slot: 4, position: "CB", defaultName: "Center Back (R)", x: 62, y: 75 },
      { slot: 5, position: "RB", defaultName: "Right Back", x: 85, y: 72 },
      { slot: 6, position: "DMF", defaultName: "Anchor Man", x: 38, y: 60 },
      { slot: 7, position: "CMF", defaultName: "Box to Box", x: 62, y: 58 },
      { slot: 8, position: "AMF", defaultName: "Classic 10", x: 50, y: 38 },
      { slot: 9, position: "LWF", defaultName: "Left Wing", x: 18, y: 22 },
      { slot: 10, position: "CF", defaultName: "Goal Poacher", x: 50, y: 16 },
      { slot: 11, position: "RWF", defaultName: "Right Wing", x: 82, y: 22 },
    ],
  },
  "4-4-2": {
    id: "4-4-2",
    name: "4-4-2 Flat",
    description: "Solid traditional twin-striker formation with width",
    positions: [
      { slot: 1, position: "GK", defaultName: "Goalkeeper", x: 50, y: 88 },
      { slot: 2, position: "LB", defaultName: "Left Back", x: 15, y: 72 },
      { slot: 3, position: "CB", defaultName: "Center Back (L)", x: 38, y: 75 },
      { slot: 4, position: "CB", defaultName: "Center Back (R)", x: 62, y: 75 },
      { slot: 5, position: "RB", defaultName: "Right Back", x: 85, y: 72 },
      { slot: 6, position: "LMF", defaultName: "Left Mid", x: 15, y: 46 },
      { slot: 7, position: "CMF", defaultName: "Central Mid (L)", x: 38, y: 52 },
      { slot: 8, position: "CMF", defaultName: "Central Mid (R)", x: 62, y: 52 },
      { slot: 9, position: "RMF", defaultName: "Right Mid", x: 85, y: 46 },
      { slot: 10, position: "CF", defaultName: "Striker (L)", x: 38, y: 18 },
      { slot: 11, position: "CF", defaultName: "Striker (R)", x: 62, y: 18 },
    ],
  },
  "4-2-3-1": {
    id: "4-2-3-1",
    name: "4-2-3-1 Balanced",
    description: "Solid defensive structure with creative trio behind lone forward",
    positions: [
      { slot: 1, position: "GK", defaultName: "Goalkeeper", x: 50, y: 88 },
      { slot: 2, position: "LB", defaultName: "Left Back", x: 15, y: 72 },
      { slot: 3, position: "CB", defaultName: "Center Back (L)", x: 38, y: 75 },
      { slot: 4, position: "CB", defaultName: "Center Back (R)", x: 62, y: 75 },
      { slot: 5, position: "RB", defaultName: "Right Back", x: 85, y: 72 },
      { slot: 6, position: "DMF", defaultName: "Pivot (L)", x: 36, y: 60 },
      { slot: 7, position: "DMF", defaultName: "Pivot (R)", x: 64, y: 60 },
      { slot: 8, position: "LMF", defaultName: "Left Attacker", x: 20, y: 38 },
      { slot: 9, position: "AMF", defaultName: "Playmaker", x: 50, y: 36 },
      { slot: 10, position: "RMF", defaultName: "Right Attacker", x: 80, y: 38 },
      { slot: 11, position: "CF", defaultName: "Target Man", x: 50, y: 16 },
    ],
  },
  "3-2-2-3": {
    id: "3-2-2-3",
    name: "3-2-2-3 (Box Midfield)",
    description: "Modern Guardiola box midfield setup with 3 center backs",
    positions: [
      { slot: 1, position: "GK", defaultName: "Goalkeeper", x: 50, y: 88 },
      { slot: 2, position: "CB", defaultName: "Left Stopper", x: 26, y: 76 },
      { slot: 3, position: "CB", defaultName: "Libero", x: 50, y: 78 },
      { slot: 4, position: "CB", defaultName: "Right Stopper", x: 74, y: 76 },
      { slot: 5, position: "DMF", defaultName: "Double Pivot (L)", x: 36, y: 60 },
      { slot: 6, position: "DMF", defaultName: "Double Pivot (R)", x: 64, y: 60 },
      { slot: 7, position: "AMF", defaultName: "Inside Left", x: 34, y: 40 },
      { slot: 8, position: "AMF", defaultName: "Inside Right", x: 66, y: 40 },
      { slot: 9, position: "LWF", defaultName: "Left Winger", x: 16, y: 20 },
      { slot: 10, position: "CF", defaultName: "Center Forward", x: 50, y: 16 },
      { slot: 11, position: "RWF", defaultName: "Right Winger", x: 84, y: 20 },
    ],
  },
  "3-5-2": {
    id: "3-5-2",
    name: "3-5-2 Wing-Backs",
    description: "Wide wing play with packed center and 2 center forwards",
    positions: [
      { slot: 1, position: "GK", defaultName: "Goalkeeper", x: 50, y: 88 },
      { slot: 2, position: "CB", defaultName: "Center Back (L)", x: 28, y: 75 },
      { slot: 3, position: "CB", defaultName: "Center Back (C)", x: 50, y: 77 },
      { slot: 4, position: "CB", defaultName: "Center Back (R)", x: 72, y: 75 },
      { slot: 5, position: "LMF", defaultName: "Left Wing-Back", x: 12, y: 48 },
      { slot: 6, position: "DMF", defaultName: "Holding Mid", x: 38, y: 58 },
      { slot: 7, position: "CMF", defaultName: "Box-to-Box", x: 62, y: 58 },
      { slot: 8, position: "RMF", defaultName: "Right Wing-Back", x: 88, y: 48 },
      { slot: 9, position: "AMF", defaultName: "Attacking Mid", x: 50, y: 38 },
      { slot: 10, position: "CF", defaultName: "Striker (L)", x: 38, y: 18 },
      { slot: 11, position: "CF", defaultName: "Striker (R)", x: 62, y: 18 },
    ],
  },
};

/**
 * Generate a complete, balanced default squad for any team name.
 */
export function generateDefaultSquad(teamName: string, formation = "4-3-3"): TeamSquad {
  const preset = FORMATION_PRESETS[formation] || FORMATION_PRESETS["4-3-3"];
  const starters: SquadPlayer[] = preset.positions.map((p, idx) => ({
    id: `starter_${idx + 1}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    name: p.defaultName,
    number: idx + 1,
    position: p.position,
    rating: idx === 9 ? 100 : idx === 5 ? 98 : idx === 0 ? 96 : 94,
    role: "starter",
    isCaptain: idx === 2,
    isKeyPlayer: idx === 9,
    pitchX: p.x,
    pitchY: p.y,
  }));

  const subs: SquadPlayer[] = [
    {
      id: `sub_1_${Date.now()}`,
      name: "Substitute GK",
      number: 12,
      position: "GK",
      rating: 90,
      role: "sub",
    },
    {
      id: `sub_2_${Date.now()}`,
      name: "Backup Defender",
      number: 14,
      position: "CB",
      rating: 92,
      role: "sub",
    },
    {
      id: `sub_3_${Date.now()}`,
      name: "Backup Fullback",
      number: 15,
      position: "LB",
      rating: 91,
      role: "sub",
    },
    {
      id: `sub_4_${Date.now()}`,
      name: "Midfield Sub",
      number: 17,
      position: "CMF",
      rating: 93,
      role: "sub",
    },
    {
      id: `sub_5_${Date.now()}`,
      name: "Winger Sub",
      number: 19,
      position: "LWF",
      rating: 94,
      role: "sub",
    },
    {
      id: `sub_6_${Date.now()}`,
      name: "Super Sub Striker",
      number: 21,
      position: "CF",
      rating: 96,
      role: "sub",
      isKeyPlayer: true,
    },
  ];

  return {
    team: teamName,
    manager: "Gamer Coach",
    formation: preset.id,
    playstyle: "Quick Counter",
    players: [...starters, ...subs],
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Re-align an existing squad's starting players' pitch positions when changing formation.
 */
export function reapplyFormationPositions(
  squad: TeamSquad,
  newFormationId: string
): TeamSquad {
  const preset = FORMATION_PRESETS[newFormationId] || FORMATION_PRESETS["4-3-3"];
  const starters = squad.players.filter((p) => p.role === "starter");
  const subs = squad.players.filter((p) => p.role === "sub");

  const updatedStarters = starters.map((p, idx) => {
    const slotPos = preset.positions[idx];
    if (slotPos) {
      return {
        ...p,
        pitchX: slotPos.x,
        pitchY: slotPos.y,
        position: slotPos.position,
      };
    }
    return p;
  });

  return {
    ...squad,
    formation: preset.id,
    players: [...updatedStarters, ...subs],
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Return position color badge theme (classic FIFA/eFootball colors).
 */
export function getPositionBadgeColor(pos: PlayerPosition): {
  bg: string;
  text: string;
  border: string;
  dot: string;
} {
  switch (pos) {
    case "GK":
      return {
        bg: "bg-amber-500/20",
        text: "text-amber-300",
        border: "border-amber-400/40",
        dot: "#f59e0b",
      };
    case "CB":
    case "LB":
    case "RB":
      return {
        bg: "bg-sky-500/20",
        text: "text-sky-300",
        border: "border-sky-400/40",
        dot: "#0ea5e9",
      };
    case "DMF":
    case "CMF":
    case "AMF":
    case "LMF":
    case "RMF":
      return {
        bg: "bg-emerald-500/20",
        text: "text-emerald-300",
        border: "border-emerald-400/40",
        dot: "#10b981",
      };
    case "LWF":
    case "RWF":
    case "CF":
    case "SS":
    default:
      return {
        bg: "bg-rose-500/20",
        text: "text-rose-300",
        border: "border-rose-400/40",
        dot: "#f43f5e",
      };
  }
}
