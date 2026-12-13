import assert from "node:assert/strict";
import sharp from "sharp";
import {
  extractDataFromImageBuffer,
  parseExtractedOcrText,
} from "../src/lib/ocr-extractor.ts";
import {
  confirmMatchResultExtraction,
  confirmPointsTableExtraction,
  getStandingsState,
  resetAllTableData,
} from "../src/lib/supabase-server.ts";

async function runWorkflowTests() {
  console.log("=== Starting Football Points Table Tracker E2E Workflow Tests ===");

  // Reset clean state
  await resetAllTableData();

  // 1. Generate a real Points Table PNG image and run real server-side OCR (Tesseract.js)
  console.log("1. Testing real OCR extraction on a Points Table PNG screenshot...");
  const tableSvg = `
    <svg width="1200" height="460" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="#ffffff" />
      <g font-family="Courier New, monospace" font-size="28" font-weight="bold" fill="#0f172a" xml:space="preserve">
        <text x="50" y="70">Pos   Team          P    W    D    L    GF   GA   GD   Pts</text>
        <text x="50" y="145">1     Liverpool     5    4    1    0    12   4    8    13</text>
        <text x="50" y="220">2     Arsenal       5    3    2    0    10   5    5    11</text>
        <text x="50" y="295">3     Chelsea       5    2    1    2    8    7    1    7</text>
        <text x="50" y="370">4     Everton       5    1    0    4    4    11   -7   3</text>
      </g>
    </svg>
  `;
  const tablePng = await sharp(Buffer.from(tableSvg)).png().toBuffer();
  const tableExtraction = await extractDataFromImageBuffer(tablePng, "image/png");
  console.log("Extracted Table Raw OCR:\n" + tableExtraction.rawText);
  console.log("Extracted Table Rows:", tableExtraction.tableRows);

  assert.equal(
    tableExtraction.screenshotType,
    "points_table",
    "Should classify PNG as points_table"
  );
  assert.ok(
    tableExtraction.tableRows && tableExtraction.tableRows.length === 4,
    `Expected 4 extracted teams, got ${tableExtraction.tableRows?.length}`
  );
  assert.equal(tableExtraction.tableRows![0].team, "Liverpool");
  assert.equal(tableExtraction.tableRows![0].Pts, 13);

  // 2. Confirm Points Table and verify initial standings
  console.log("2. Confirming extracted Points Table and verifying standings math...");
  const initialStandings = await confirmPointsTableExtraction({
    rows: tableExtraction.tableRows!,
  });

  assert.equal(initialStandings.length, 4);
  assert.equal(initialStandings[0].pos, 1);
  assert.equal(initialStandings[0].team, "Liverpool");
  assert.equal(initialStandings[0].Pts, 13);
  assert.equal(initialStandings[1].pos, 2);
  assert.equal(initialStandings[1].team, "Arsenal");
  assert.equal(initialStandings[1].Pts, 11);

  // 3. Generate a real Match Score PNG image and run real server-side OCR
  console.log("3. Testing real OCR extraction on a Match Result PNG screenshot...");
  const matchSvg = `
    <svg width="900" height="320" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="#ffffff" />
      <text x="450" y="75" font-family="Arial, Helvetica, sans-serif" font-size="24" font-weight="bold" fill="#334155" text-anchor="middle">
        FULL TIME
      </text>
      <text x="450" y="185" font-family="Arial, Helvetica, sans-serif" font-size="48" font-weight="bold" fill="#0f172a" text-anchor="middle">
        Arsenal 3 - 1 Chelsea
      </text>
    </svg>
  `;
  const matchPng = await sharp(Buffer.from(matchSvg)).png().toBuffer();
  const matchExtraction = await extractDataFromImageBuffer(matchPng, "image/png");

  assert.equal(
    matchExtraction.screenshotType,
    "match_result",
    "Should classify PNG as match_result"
  );
  assert.ok(matchExtraction.matchData, "Should include matchData");
  assert.equal(matchExtraction.matchData!.homeTeam, "Arsenal");
  assert.equal(matchExtraction.matchData!.awayTeam, "Chelsea");
  assert.equal(matchExtraction.matchData!.homeScore, 3);
  assert.equal(matchExtraction.matchData!.awayScore, 1);

  // 4. Confirm Match Result and verify updated table & re-sorting
  console.log("4. Confirming Match Result (Arsenal 3 - 1 Chelsea) and verifying table update...");
  const { standings: updatedStandings } = await confirmMatchResultExtraction({
    homeTeam: matchExtraction.matchData!.homeTeam,
    awayTeam: matchExtraction.matchData!.awayTeam,
    homeScore: matchExtraction.matchData!.homeScore!,
    awayScore: matchExtraction.matchData!.awayScore!,
  });

  // Arsenal now has 4W 2D 0L = 14 Pts, GF=13, GA=6, GD=+7 -> overtakes Liverpool (13 Pts) for Pos 1!
  assert.equal(updatedStandings[0].pos, 1);
  assert.equal(updatedStandings[0].team, "Arsenal");
  assert.equal(updatedStandings[0].P, 6);
  assert.equal(updatedStandings[0].W, 4);
  assert.equal(updatedStandings[0].D, 2);
  assert.equal(updatedStandings[0].L, 0);
  assert.equal(updatedStandings[0].GF, 13);
  assert.equal(updatedStandings[0].GA, 6);
  assert.equal(updatedStandings[0].GD, 7);
  assert.equal(updatedStandings[0].Pts, 14);

  // Chelsea now has 2W 1D 3L = 7 Pts, GF=9, GA=10, GD=-1
  const chelsea = updatedStandings.find((t) => t.team === "Chelsea")!;
  assert.equal(chelsea.P, 6);
  assert.equal(chelsea.L, 3);
  assert.equal(chelsea.GF, 9);
  assert.equal(chelsea.GA, 10);
  assert.equal(chelsea.GD, -1);
  assert.equal(chelsea.Pts, 7);

  // 5. Verify duplicate match prevention
  console.log("5. Verifying duplicate match protection...");
  let duplicateBlocked = false;
  try {
    await confirmMatchResultExtraction({
      homeTeam: "Arsenal",
      awayTeam: "Chelsea",
      homeScore: 3,
      awayScore: 1,
    });
  } catch (err) {
    duplicateBlocked =
      err instanceof Error && err.message.toLowerCase().includes("duplicate");
  }
  assert.equal(
    duplicateBlocked,
    true,
    "Submitting the same match twice must be blocked"
  );

  // 6. Verify unreadable values are never guessed
  console.log("6. Verifying unreadable scores are never guessed...");
  const unclearResult = parseExtractedOcrText("Arsenal ? - 1 Chelsea", 80);
  assert.equal(unclearResult.screenshotType, "match_result");
  assert.equal(unclearResult.matchData?.homeScore, null);
  assert.ok(unclearResult.unclearFields.length > 0);

  // Verify persisted state
  const finalState = await getStandingsState();
  assert.equal(finalState.standings.length, 4);
  assert.equal(finalState.recentMatches.length, 1);

  // 7. Test Multiple Screenshot Batch Extraction (including eFootball scoreboard + multiple matches)
  console.log("7. Testing Multiple Screenshot Batch Extraction & Table Update...");
  const fs = await import("node:fs/promises");
  await fs.rm("./public/uploads", { recursive: true, force: true });
  await fs.rm("./.data", { recursive: true, force: true });
  await resetAllTableData();

  const makeEfootballMatchPng = async (
    home: string,
    hs: number,
    as: number,
    away: string
  ) => {
    const svg = `
      <svg width="1024" height="462" xmlns="http://www.w3.org/2000/svg">
        <rect width="1024" height="462" fill="#091428" />
        <rect x="12" y="66" width="1000" height="40" fill="#02085a" />
        <text x="430" y="95" font-family="Arial, Helvetica, sans-serif" font-size="27" font-weight="bold" fill="#eefc00" text-anchor="end">${home}</text>
        <rect x="454" y="69" width="36" height="34" fill="#eefc00" />
        <text x="472" y="95" font-family="Arial, Helvetica, sans-serif" font-size="25" font-weight="bold" fill="#02085a" text-anchor="middle">${hs}</text>
        <circle cx="512" cy="86" r="13" fill="none" stroke="#eefc00" stroke-width="3" />
        <line x1="503" y1="86" x2="521" y2="86" stroke="#eefc00" stroke-width="3" />
        <rect x="530" y="69" width="36" height="34" fill="#eefc00" />
        <text x="548" y="95" font-family="Arial, Helvetica, sans-serif" font-size="25" font-weight="bold" fill="#02085a" text-anchor="middle">${as}</text>
        <text x="592" y="95" font-family="Arial, Helvetica, sans-serif" font-size="27" font-weight="bold" fill="#eefc00" text-anchor="start">${away}</text>
        <rect x="12" y="106" width="1000" height="20" fill="#eefc00" />
        <text x="512" y="121" font-family="Arial, Helvetica, sans-serif" font-size="14" font-weight="bold" fill="#02085a" text-anchor="middle">Full Time</text>
        <rect x="346" y="126" width="332" height="260" fill="#02085a" />
        <g font-family="Arial, Helvetica, sans-serif" font-size="14" font-weight="bold" fill="#ffffff" text-anchor="middle">
          <text x="390" y="145">63%</text><text x="512" y="145" fill="#eefc00">Possession</text><text x="634" y="145">37%</text>
          <text x="390" y="170">6</text><text x="512" y="170" fill="#eefc00">Shots</text><text x="634" y="170">2</text>
          <text x="390" y="195">6</text><text x="512" y="195" fill="#eefc00">Shots on Target</text><text x="634" y="195">2</text>
        </g>
      </svg>
    `;
    return sharp(Buffer.from(svg)).png().toBuffer();
  };

  const efootballPath =
    "C:/Users/Jahin/.gemini/antigravity/brain/59f7a595-7ac9-4e7d-837a-a872fee7cce0/.user_uploaded/media_1793287443100_bbd3f2c3.jpg";
  const shot1 = await fs.readFile(efootballPath);
  const shot2 = await makeEfootballMatchPng("Blackninja", 2, 0, "Arsenal");
  const shot3 = await makeEfootballMatchPng("Zenit", 2, 2, "Chelsea");
  const shot4 = await makeEfootballMatchPng("Arsenal", 1, 1, "Chelsea");

  const { uploadScreenshotAndSaveRecord } = await import(
    "../src/lib/supabase-server.ts"
  );

  const batchFiles = [
    { name: "match-1-zenit-vs-blackninja.jpg", mime: "image/jpeg", buf: shot1 },
    { name: "match-2-blackninja-vs-arsenal.png", mime: "image/png", buf: shot2 },
    { name: "match-3-zenit-vs-chelsea.png", mime: "image/png", buf: shot3 },
    { name: "match-4-arsenal-vs-chelsea.png", mime: "image/png", buf: shot4 },
  ];

  for (const item of batchFiles) {
    const ext = await extractDataFromImageBuffer(item.buf, item.mime);
    if (ext.screenshotType !== "match_result") {
      console.log("Failed item:", item.name, ext);
    }
    assert.equal(ext.screenshotType, "match_result");
    assert.ok(ext.matchData);

    const saved = await uploadScreenshotAndSaveRecord({
      buffer: item.buf,
      fileName: item.name,
      mimeType: item.mime,
      screenshotType: ext.screenshotType,
      extractionEngine: ext.extractionEngine,
      rawText: ext.rawText,
      extractedPayload: {
        confidenceNote: ext.confidenceNote,
        unclearFields: ext.unclearFields,
        matchData: ext.matchData,
      },
    });

    await confirmMatchResultExtraction({
      screenshotId: saved.id,
      homeTeam: ext.matchData.homeTeam,
      awayTeam: ext.matchData.awayTeam,
      homeScore: ext.matchData.homeScore!,
      awayScore: ext.matchData.awayScore!,
    });
    console.log(
      `   Confirmed ${item.name}: ${ext.matchData.homeTeam} ${ext.matchData.homeScore} - ${ext.matchData.awayScore} ${ext.matchData.awayTeam}`
    );
  }

  const batchState = await getStandingsState();
  assert.equal(batchState.standings.length, 4);
  assert.equal(batchState.recentMatches.length, 4);
  assert.equal(batchState.standings[0].team, "Zenit");
  assert.equal(batchState.standings[0].Pts, 4);
  console.log("Final Multi-Screenshot Standings:", batchState.standings);

  // 8. Home & Away (1st Leg / 2nd Leg) duplicate prevention + Edit
  console.log("8. Testing 1st Leg / 2nd Leg duplicate prevention & editing...");
  await fs.rm("./.data", { recursive: true, force: true });
  await resetAllTableData();
  const { updateMatchEntry } = await import("../src/lib/supabase-server.ts");

  const leg1 = await confirmMatchResultExtraction({
    homeTeam: "Zenit",
    awayTeam: "Blackninja",
    homeScore: 3,
    awayScore: 1,
  });
  assert.ok(leg1.match, "1st Leg should be saved");

  const expectBlocked = async (h: string, a: string, hs: number, as: number) => {
    let blocked = false;
    try {
      await confirmMatchResultExtraction({ homeTeam: h, awayTeam: a, homeScore: hs, awayScore: as });
    } catch (err) {
      blocked = err instanceof Error && err.message.toLowerCase().includes("duplicate");
    }
    assert.equal(blocked, true, `${h} vs ${a} should be blocked`);
  };

  // Same Home/Away direction again (even different score) -> blocked
  await expectBlocked("Zenit", "Blackninja", 2, 0);

  // 2nd Leg (swapped) -> allowed
  await confirmMatchResultExtraction({
    homeTeam: "Blackninja",
    awayTeam: "Zenit",
    homeScore: 2,
    awayScore: 2,
  });

  // 3rd match in either direction -> blocked
  await expectBlocked("Blackninja", "Zenit", 1, 0);
  await expectBlocked("Zenit", "Blackninja", 1, 0);

  let legState = await getStandingsState();
  let zenit = legState.standings.find((t) => t.team === "Zenit")!;
  assert.equal(zenit.P, 2);
  assert.equal(zenit.Pts, 4); // W + D
  assert.equal(zenit.GF, 5);
  assert.equal(zenit.GA, 3);

  // Edit 1st Leg: Zenit 3-1 -> Zenit 0-1 (loss)
  await updateMatchEntry({
    matchId: leg1.match.id,
    homeTeam: "Zenit",
    awayTeam: "Blackninja",
    homeScore: 0,
    awayScore: 1,
  });
  legState = await getStandingsState();
  zenit = legState.standings.find((t) => t.team === "Zenit")!;
  const bn = legState.standings.find((t) => t.team === "Blackninja")!;
  assert.equal(zenit.P, 2);
  assert.equal(zenit.W, 0);
  assert.equal(zenit.L, 1);
  assert.equal(zenit.Pts, 1);
  assert.equal(zenit.GF, 2);
  assert.equal(zenit.GA, 3);
  assert.equal(bn.Pts, 4);
  assert.equal(legState.recentMatches.length, 2);
  console.log("   1st/2nd Leg rules and edit verified.");

  console.log("=== ALL WORKFLOW TESTS PASSED SUCCESSFULLY ===");
}

runWorkflowTests().catch((err) => {
  console.error("Workflow test failed:", err);
  process.exit(1);
});
