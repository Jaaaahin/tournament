import { FixtureRecord } from "./types";
import { normalizeTeamName } from "./table-engine";

/**
 * Standard Berger / round-robin scheduling algorithm.
 * Generates 1st Leg (Home) and optionally 2nd Leg (Away / Return) fixtures for an arbitrary list of teams.
 */
export function generateRoundRobinFixtures(
  teamNames: string[],
  options?: { includeSecondLeg?: boolean }
): FixtureRecord[] {
  const includeSecondLeg = options?.includeSecondLeg !== false;
  const seenNormalized = new Set<string>();
  const cleanTeams: string[] = [];
  for (const raw of teamNames) {
    const trimmed = raw.trim().replace(/\s+/g, " ");
    const norm = normalizeTeamName(trimmed);
    if (!norm || seenNormalized.has(norm)) continue;
    seenNormalized.add(norm);
    cleanTeams.push(trimmed);
  }

  if (cleanTeams.length < 2) {
    return [];
  }

  const teams = [...cleanTeams];
  // If odd number of teams, add a dummy bye
  const hasDummy = teams.length % 2 !== 0;
  if (hasDummy) {
    teams.push("__BYE__");
  }

  const numTeams = teams.length;
  const numRounds = numTeams - 1;
  const matchesPerRound = numTeams / 2;

  const leg1Fixtures: FixtureRecord[] = [];
  const leg2Fixtures: FixtureRecord[] = [];

  // Round-robin scheduling using polygon rotation
  const teamPool = [...teams];

  for (let round = 0; round < numRounds; round++) {
    for (let match = 0; match < matchesPerRound; match++) {
      const home = teamPool[match];
      const away = teamPool[numTeams - 1 - match];

      if (home === "__BYE__" || away === "__BYE__") {
        continue;
      }

      // Alternate home/away to balance matches
      const isEvenRound = round % 2 === 0;
      const actualHome = isEvenRound ? home : away;
      const actualAway = isEvenRound ? away : home;

      const fixture1: FixtureRecord = {
        id: `fix-${round + 1}-${normalizeTeamName(actualHome)}-vs-${normalizeTeamName(actualAway)}`,
        matchday: round + 1,
        leg: 1,
        homeTeam: actualHome,
        awayTeam: actualAway,
        homeScore: null,
        awayScore: null,
        status: "scheduled",
        createdAt: new Date().toISOString(),
      };
      leg1Fixtures.push(fixture1);

      if (includeSecondLeg) {
        // 2nd Leg (Reversed Home & Away)
        const fixture2: FixtureRecord = {
          id: `fix-${round + numRounds + 1}-${normalizeTeamName(actualAway)}-vs-${normalizeTeamName(actualHome)}`,
          matchday: round + numRounds + 1,
          leg: 2,
          homeTeam: actualAway,
          awayTeam: actualHome,
          homeScore: null,
          awayScore: null,
          status: "scheduled",
          createdAt: new Date().toISOString(),
        };
        leg2Fixtures.push(fixture2);
      }
    }

    // Rotate pool keeping team 0 fixed
    const last = teamPool.pop()!;
    teamPool.splice(1, 0, last);
  }

  return includeSecondLeg ? [...leg1Fixtures, ...leg2Fixtures] : leg1Fixtures;
}
