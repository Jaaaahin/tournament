import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  normalizeTeamName,
  computeRowStats,
  sortAndRankStandings,
  buildTableFromExtractedRows,
  applyMatchResultToTable,
  reverseMatchResultFromTable,
  createMatchSignature,
  checkHomeAwayDuplicate,
  validateMatchData,
  validateTableRows,
} from "../src/lib/table-engine.ts";
import { generateRoundRobinFixtures } from "../src/lib/fixture-engine.ts";
import {
  FORMATION_PRESETS,
  generateDefaultSquad,
  reapplyFormationPositions,
  getPositionBadgeColor,
} from "../src/lib/formation-presets.ts";
import { parseExtractedOcrText } from "../src/lib/ocr-extractor.ts";

describe("UNIT: table-engine", () => {
  it("UT-01: normalizeTeamName trims, collapses spaces, lowercases, and preserves special chars", () => {
    assert.equal(normalizeTeamName("  Real   Madrid  "), "real madrid");
    assert.equal(normalizeTeamName("FC_Blunders#1"), "fc_blunders#1");
    assert.equal(normalizeTeamName("xX_Pro*Gamer_Xx"), "xx_pro*gamer_xx");
  });

  it("UT-02: computeRowStats computes P, GD, Pts correctly and clamps negatives/floats", () => {
    const row = computeRowStats({ team: "  Arsenal  ", W: 4, D: 2, L: 1, GF: 15, GA: 6 });
    assert.equal(row.team, "Arsenal");
    assert.equal(row.teamNormalized, "arsenal");
    assert.equal(row.P, 7);
    assert.equal(row.GD, 9);
    assert.equal(row.Pts, 14);

    const clamped = computeRowStats({ team: "Test", W: -2, D: 1.9, L: 0, GF: -5, GA: 3 });
    assert.equal(clamped.W, 0);
    assert.equal(clamped.D, 1);
    assert.equal(clamped.GF, 0);
    assert.equal(clamped.GD, -3);
    assert.equal(clamped.Pts, 1);
  });

  it("UT-03: sortAndRankStandings enforces tie-breakers (Pts > GD > GF > Alphabetical)", () => {
    const ranked = sortAndRankStandings([
      { team: "Zeta", teamNormalized: "zeta", P: 2, W: 1, D: 0, L: 1, GF: 3, GA: 3, GD: 0, Pts: 3 },
      { team: "Alpha", teamNormalized: "alpha", P: 2, W: 1, D: 0, L: 1, GF: 3, GA: 3, GD: 0, Pts: 3 },
      { team: "Beta", teamNormalized: "beta", P: 2, W: 1, D: 0, L: 1, GF: 5, GA: 5, GD: 0, Pts: 3 },
      { team: "Gamma", teamNormalized: "gamma", P: 2, W: 1, D: 0, L: 1, GF: 4, GA: 2, GD: 2, Pts: 3 },
      { team: "Leader", teamNormalized: "leader", P: 2, W: 2, D: 0, L: 0, GF: 2, GA: 0, GD: 2, Pts: 6 },
    ]);

    assert.deepEqual(
      ranked.map((r) => ({ pos: r.pos, team: r.team })),
      [
        { pos: 1, team: "Leader" },
        { pos: 2, team: "Gamma" },
        { pos: 3, team: "Beta" },
        { pos: 4, team: "Alpha" },
        { pos: 5, team: "Zeta" },
      ]
    );
  });

  it("UT-04: buildTableFromExtractedRows deduplicates case-insensitively and ignores blank rows", () => {
    const table = buildTableFromExtractedRows([
      { team: "  ", P: 1, W: 1, D: 0, L: 0, GF: 1, GA: 0, GD: 1, Pts: 3 },
      { team: "Zenit", P: 2, W: 1, D: 1, L: 0, GF: 4, GA: 2, GD: 2, Pts: 4 },
      { team: "zenit", P: 3, W: 2, D: 1, L: 0, GF: 6, GA: 2, GD: 4, Pts: 7 },
      { team: "Blackninja", P: 3, W: 1, D: 0, L: 2, GF: 2, GA: 5, GD: -3, Pts: 3 },
    ]);
    assert.equal(table.length, 2);
    assert.equal(table[0].team, "zenit");
    assert.equal(table[0].Pts, 7);
  });

  it("UT-05: applyMatchResultToTable handles Win, Draw, Loss, and new team creation", () => {
    let table = applyMatchResultToTable([], {
      homeTeam: "Zenit",
      awayTeam: "Blackninja",
      homeScore: 3,
      awayScore: 1,
    });
    assert.equal(table.length, 2);
    assert.equal(table[0].team, "Zenit");
    assert.equal(table[0].Pts, 3);
    assert.equal(table[0].GD, 2);
    assert.equal(table[1].team, "Blackninja");
    assert.equal(table[1].Pts, 0);
    assert.equal(table[1].GD, -2);

    table = applyMatchResultToTable(table, {
      homeTeam: "Blackninja",
      awayTeam: "Zenit",
      homeScore: 2,
      awayScore: 2,
    });
    const zenit = table.find((t) => t.team === "Zenit")!;
    const bn = table.find((t) => t.team === "Blackninja")!;
    assert.equal(zenit.P, 2);
    assert.equal(zenit.W, 1);
    assert.equal(zenit.D, 1);
    assert.equal(zenit.Pts, 4);
    assert.equal(bn.P, 2);
    assert.equal(bn.D, 1);
    assert.equal(bn.L, 1);
    assert.equal(bn.Pts, 1);
  });

  it("UT-06: applyMatchResultToTable rejects invalid inputs (same team, blank, negative, float)", () => {
    assert.throws(
      () => applyMatchResultToTable([], { homeTeam: "Arsenal", awayTeam: "arsenal", homeScore: 1, awayScore: 0 }),
      /cannot be the same/i
    );
    assert.throws(
      () => applyMatchResultToTable([], { homeTeam: "", awayTeam: "Chelsea", homeScore: 1, awayScore: 0 }),
      /required/i
    );
    assert.throws(
      () => applyMatchResultToTable([], { homeTeam: "Arsenal", awayTeam: "Chelsea", homeScore: -1, awayScore: 0 }),
      /non-negative integers/i
    );
    assert.throws(
      () => applyMatchResultToTable([], { homeTeam: "Arsenal", awayTeam: "Chelsea", homeScore: 1.5, awayScore: 0 }),
      /non-negative integers/i
    );
  });

  it("UT-07: reverseMatchResultFromTable accurately subtracts stats and prunes 0-match teams", () => {
    const initial = applyMatchResultToTable([], {
      homeTeam: "Zenit",
      awayTeam: "Blackninja",
      homeScore: 3,
      awayScore: 1,
    });
    const reversed = reverseMatchResultFromTable(initial, {
      homeTeam: "Zenit",
      awayTeam: "Blackninja",
      homeScore: 3,
      awayScore: 1,
    });
    assert.equal(reversed.length, 0);

    const twoMatches = applyMatchResultToTable(initial, {
      homeTeam: "Zenit",
      awayTeam: "Arsenal",
      homeScore: 0,
      awayScore: 2,
    });
    const afterUndoFirst = reverseMatchResultFromTable(twoMatches, {
      homeTeam: "Zenit",
      awayTeam: "Blackninja",
      homeScore: 3,
      awayScore: 1,
    });
    assert.equal(afterUndoFirst.length, 2);
    const arsenal = afterUndoFirst.find((t) => t.team === "Arsenal")!;
    const zenit = afterUndoFirst.find((t) => t.team === "Zenit")!;
    assert.equal(arsenal.Pts, 3);
    assert.equal(zenit.Pts, 0);
    assert.equal(zenit.P, 1);
  });

  it("UT-08: checkHomeAwayDuplicate allows 1st & 2nd leg, blocks repeat leg or 3rd match", () => {
    const existing = [
      { id: "m1", homeTeam: "Zenit", awayTeam: "Blackninja", homeScore: 3, awayScore: 1 },
    ];
    // Same Home/Away blocked
    const dupSame = checkHomeAwayDuplicate(existing, { homeTeam: "zenit", awayTeam: "BLACKNINJA" });
    assert.ok(dupSame && /Duplicate Home\/Away leg/i.test(dupSame));

    // Reversed 2nd leg allowed
    const secondLeg = checkHomeAwayDuplicate(existing, { homeTeam: "Blackninja", awayTeam: "Zenit" });
    assert.equal(secondLeg, null);

    // Editing m1 itself via excludeMatchId allowed
    const editSame = checkHomeAwayDuplicate(existing, { homeTeam: "Zenit", awayTeam: "Blackninja" }, "m1");
    assert.equal(editSame, null);

    // After both legs recorded, 3rd match blocked
    const bothLegs = [
      ...existing,
      { id: "m2", homeTeam: "Blackninja", awayTeam: "Zenit", homeScore: 2, awayScore: 0 },
    ];
    const thirdMatch = checkHomeAwayDuplicate(bothLegs, { homeTeam: "Zenit", awayTeam: "Blackninja" });
    assert.ok(thirdMatch && /Both 1st Leg and 2nd Leg/i.test(thirdMatch));
    assert.equal(createMatchSignature({ homeTeam: "Zenit", awayTeam: "Blackninja" }), "zenit__vs__blackninja");
  });

  it("UT-09: validateMatchData rejects empty-string or non-integer scores (DEFECT CHECK)", () => {
    // Valid case
    assert.deepEqual(
      validateMatchData({ homeTeam: "A", awayTeam: "B", homeScore: 2, awayScore: 1 }),
      []
    );
    // Null scores rejected
    assert.ok(validateMatchData({ homeTeam: "A", awayTeam: "B", homeScore: null, awayScore: 1 }).length > 0);
    // Empty string coerced as score should be rejected!
    const emptyStrIssues = validateMatchData({
      homeTeam: "A",
      awayTeam: "B",
      homeScore: "" as unknown as number,
      awayScore: 1,
    });
    assert.ok(
      emptyStrIssues.length > 0,
      "BUG: validateMatchData accepted empty string '' as valid score 0"
    );
  });

  it("UT-10: validateMatchData rejects fractional scores like 1.5 (DEFECT CHECK)", () => {
    const floatIssues = validateMatchData({
      homeTeam: "A",
      awayTeam: "B",
      homeScore: 1.5,
      awayScore: 2,
    });
    assert.ok(
      floatIssues.length > 0,
      "BUG: validateMatchData accepted fractional score 1.5 without error"
    );
  });

  it("UT-11: validateTableRows detects duplicates, missing team names, and invalid numbers", () => {
    assert.ok(validateTableRows([]).length > 0);
    const dupIssues = validateTableRows([
      { team: "Arsenal", P: 1, W: 1, D: 0, L: 0, GF: 2, GA: 0, GD: 2, Pts: 3 },
      { team: "arsenal", P: 1, W: 0, D: 1, L: 0, GF: 1, GA: 1, GD: 0, Pts: 1 },
    ]);
    assert.ok(dupIssues.some((msg) => /Duplicate team name/i.test(msg)));
  });
});

describe("UNIT: fixture-engine", () => {
  it("UT-12: generateRoundRobinFixtures returns empty for <2 teams", () => {
    assert.deepEqual(generateRoundRobinFixtures([]), []);
    assert.deepEqual(generateRoundRobinFixtures(["SoloFC"]), []);
  });

  it("UT-13: generateRoundRobinFixtures generates balanced 2-leg schedule for 4 teams", () => {
    const fixtures = generateRoundRobinFixtures(["A", "B", "C", "D"], { includeSecondLeg: true });
    // 4 teams => 4 * 3 = 12 matches across 6 matchdays
    assert.equal(fixtures.length, 12);
    const leg1 = fixtures.filter((f) => f.leg === 1);
    const leg2 = fixtures.filter((f) => f.leg === 2);
    assert.equal(leg1.length, 6);
    assert.equal(leg2.length, 6);
    // Every directed pair appears exactly once
    const pairs = new Set(fixtures.map((f) => `${f.homeTeam}->${f.awayTeam}`));
    assert.equal(pairs.size, 12);
  });

  it("UT-14: generateRoundRobinFixtures handles odd number of teams (3 teams with BYE)", () => {
    const fixtures = generateRoundRobinFixtures(["A", "B", "C"], { includeSecondLeg: false });
    // 3 teams single leg => 3 matches, no __BYE__
    assert.equal(fixtures.length, 3);
    assert.ok(fixtures.every((f) => f.homeTeam !== "__BYE__" && f.awayTeam !== "__BYE__"));
  });

  it("UT-15: generateRoundRobinFixtures deduplicates team names case-insensitively (DEFECT CHECK)", () => {
    const fixtures = generateRoundRobinFixtures(["Arsenal", "arsenal"], { includeSecondLeg: false });
    assert.equal(
      fixtures.length,
      0,
      `BUG: Case-different duplicate teams ['Arsenal', 'arsenal'] generated ${fixtures.length} self-match fixture(s)`
    );
  });
});

describe("UNIT: formation-presets", () => {
  it("UT-16: all formation presets have 11 unique valid slots and 1 GK", () => {
    const keys = Object.keys(FORMATION_PRESETS);
    assert.ok(keys.length >= 6);
    for (const key of keys) {
      const preset = FORMATION_PRESETS[key];
      assert.equal(preset.positions.length, 11, `${key} should have 11 positions`);
      const gks = preset.positions.filter((p) => p.position === "GK");
      assert.equal(gks.length, 1, `${key} should have exactly 1 GK`);
      for (const pos of preset.positions) {
        assert.ok(pos.x >= 0 && pos.x <= 100, `${key} x out of range`);
        assert.ok(pos.y >= 0 && pos.y <= 100, `${key} y out of range`);
      }
    }
  });

  it("UT-17: generateDefaultSquad creates 11 starters, 6 subs, and exactly 1 captain (DEFECT CHECK)", () => {
    const squad = generateDefaultSquad("Zenit", "4-2-1-3");
    assert.equal(squad.formation, "4-2-1-3");
    const starters = squad.players.filter((p) => p.role === "starter");
    const subs = squad.players.filter((p) => p.role === "sub");
    assert.equal(starters.length, 11);
    assert.equal(subs.length, 6);
    const captains = squad.players.filter((p) => p.isCaptain);
    assert.equal(
      captains.length,
      1,
      `BUG: Default squad assigns ${captains.length} captains (${captains.map((c) => c.name).join(", ")}) instead of 1`
    );
  });

  it("UT-18: reapplyFormationPositions updates coordinates and formation id cleanly", () => {
    const squad = generateDefaultSquad("Zenit", "4-3-3");
    const updated = reapplyFormationPositions(squad, "3-5-2");
    assert.equal(updated.formation, "3-5-2");
    const starters = updated.players.filter((p) => p.role === "starter");
    assert.equal(starters.length, 11);
    // Slot 2 in 3-5-2 is CB at x=28, y=75
    assert.equal(starters[1].pitchX, 28);
    assert.equal(starters[1].pitchY, 75);
  });

  it("UT-19: getPositionBadgeColor returns distinct color themes for GK/DEF/MID/FWD", () => {
    assert.equal(getPositionBadgeColor("GK").dot, "#f59e0b");
    assert.equal(getPositionBadgeColor("CB").dot, "#0ea5e9");
    assert.equal(getPositionBadgeColor("CMF").dot, "#10b981");
    assert.equal(getPositionBadgeColor("CF").dot, "#f43f5e");
  });
});

describe("UNIT: ocr-extractor (pure text parser)", () => {
  it("UT-20: parses standard P-first football points table accurately", () => {
    const raw = `
      Pos Team P W D L GF GA GD Pts
      1 Liverpool 5 4 1 0 12 4 8 13
      2 Arsenal 5 3 2 0 10 5 5 11
      3 Chelsea 5 2 1 2 8 7 1 7
    `;
    const parsed = parseExtractedOcrText(raw, 92);
    assert.equal(parsed.screenshotType, "points_table");
    assert.equal(parsed.tableRows?.length, 3);
    assert.equal(parsed.tableRows![0].team, "Liverpool");
    assert.equal(parsed.tableRows![0].Pts, 13);
    assert.equal(parsed.tableRows![2].team, "Chelsea");
    assert.equal(parsed.tableRows![2].P, 5);
    assert.equal(parsed.tableRows![2].Pts, 7);
  });

  it("UT-21: parses PTS-first external table layout accurately", () => {
    const raw = `
      Team PTS MP W D L GF GA GD
      Zenit 9 3 3 0 0 8 2 6
      Blackninja 4 3 1 1 1 4 4 0
    `;
    const parsed = parseExtractedOcrText(raw, 90);
    assert.equal(parsed.screenshotType, "points_table");
    assert.equal(parsed.tableRows?.length, 2);
    assert.equal(parsed.tableRows![0].Pts, 9);
    assert.equal(parsed.tableRows![0].P, 3);
    assert.equal(parsed.tableRows![0].W, 3);
  });

  it("UT-22: parses match result lines and preserves gamer tag special characters", () => {
    const parsed = parseExtractedOcrText("xX_Zenit*FC 3 - 1 Black_Ninja#9\nFull Time", 95);
    assert.equal(parsed.screenshotType, "match_result");
    assert.equal(parsed.matchData?.homeTeam, "xX_Zenit*FC");
    assert.equal(parsed.matchData?.awayTeam, "Black_Ninja#9");
    assert.equal(parsed.matchData?.homeScore, 3);
    assert.equal(parsed.matchData?.awayScore, 1);
  });

  it("UT-23: never guesses unreadable match scores", () => {
    const parsed = parseExtractedOcrText("Manchester City ? - 2 Arsenal\nFull Time", 60);
    assert.equal(parsed.screenshotType, "match_result");
    assert.equal(parsed.matchData?.homeScore, null);
    assert.equal(parsed.matchData?.awayScore, 2);
    assert.ok(parsed.unclearFields.length > 0);
  });

  it("UT-24: snaps minor OCR typos to known tournament teams", () => {
    const parsed = parseExtractedOcrText("Zen1t 2 - 0 Blackn1nja\nFull Time", 88, [
      "Zenit",
      "Blackninja",
    ]);
    assert.equal(parsed.screenshotType, "match_result");
    assert.equal(parsed.matchData?.homeTeam, "Zenit");
    assert.equal(parsed.matchData?.awayTeam, "Blackninja");
  });
});
