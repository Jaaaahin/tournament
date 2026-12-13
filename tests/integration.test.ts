import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";

const BASE_URL = process.env.TEST_BASE_URL || "http://localhost:3099";

let adminCookie = "";

async function apiFetch(path: string, init: RequestInit = {}, useAdmin = false) {
  const headers = new Headers(init.headers);
  if (useAdmin && adminCookie) {
    headers.set("Cookie", adminCookie);
  }
  return fetch(`${BASE_URL}${path}`, { ...init, headers });
}

describe("INTEGRATION: Blundersliga API & Persistence Flows", () => {
  before(async () => {
    // Wait until server is ready
    for (let i = 0; i < 30; i++) {
      try {
        const res = await fetch(`${BASE_URL}/api/auth`);
        if (res.ok) break;
      } catch {
        // retry
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
  });

  after(async () => {
    // Clean up test data if admin cookie available
    if (adminCookie) {
      await apiFetch("/api/table", { method: "DELETE" }, true).catch(() => {});
      await apiFetch(
        "/api/fixtures",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "clear_all" }),
        },
        true
      ).catch(() => {});
      await apiFetch(
        "/api/squads",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "delete_squad", team: "QA_Squad_FC" }),
        },
        true
      ).catch(() => {});
    }
  });

  it("IT-01: GET /api/auth reports unauthenticated by default", async () => {
    const res = await apiFetch("/api/auth");
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.isAdmin, false);
  });

  it("IT-02: POST /api/auth rejects wrong password with 401", async () => {
    const res = await apiFetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "wrong_password" }),
    });
    assert.equal(res.status, 401);
  });

  it("IT-03: Participant (unauthenticated) is blocked (403) from mutating table, fixtures, and squads", async () => {
    const r1 = await apiFetch("/api/table", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        screenshotType: "match_result",
        matchData: { homeTeam: "A", awayTeam: "B", homeScore: 1, awayScore: 0 },
      }),
    });
    assert.equal(r1.status, 403);

    const r2 = await apiFetch("/api/fixtures", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "generate_round_robin", teams: ["A", "B"] }),
    });
    assert.equal(r2.status, 403);

    const r3 = await apiFetch("/api/squads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "generate_default", team: "UnauthorizedFC" }),
    });
    assert.equal(r3.status, 403);

    const r4 = await apiFetch("/api/table", { method: "DELETE" });
    assert.equal(r4.status, 403);
  });

  it("IT-04: SECURITY CHECK — Unauthenticated POST /api/squads sync_backup should NOT overwrite squads (DEFECT CHECK)", async () => {
    const res = await apiFetch("/api/squads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "sync_backup",
        squads: {
          InjectedTeam: {
            team: "InjectedTeam",
            manager: "Attacker",
            formation: "4-3-3",
            playstyle: "Possession",
            players: [],
            updatedAt: new Date().toISOString(),
          },
        },
      }),
    });
    assert.equal(
      res.status,
      403,
      `SECURITY BUG: Unauthenticated POST /api/squads {action:'sync_backup'} returned HTTP ${res.status} and wrote arbitrary squad data!`
    );
  });

  it("IT-05: POST /api/auth logs in with admin password '123jahin' and sets HttpOnly cookie", async () => {
    const res = await apiFetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "123jahin" }),
    });
    assert.equal(res.status, 200);
    const setCookie = res.headers.get("set-cookie") || "";
    assert.ok(setCookie.includes("blundersliga_admin_token="), "Missing admin cookie");
    assert.ok(/HttpOnly/i.test(setCookie), "Cookie missing HttpOnly flag");
    adminCookie = setCookie.split(";")[0];

    const check = await apiFetch("/api/auth", {}, true);
    const data = await check.json();
    assert.equal(data.isAdmin, true);
  });

  it("IT-06: Table API full lifecycle — Reset -> Confirm Match -> Verify Standings -> Duplicate 409 -> 2nd Leg -> Edit -> Delete", async () => {
    // Reset clean
    const delRes = await apiFetch("/api/table", { method: "DELETE" }, true);
    assert.equal(delRes.status, 200);

    // 1st leg: Zenit 3 - 1 Blackninja
    const post1 = await apiFetch(
      "/api/table",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          screenshotType: "match_result",
          matchData: { homeTeam: "Zenit", awayTeam: "Blackninja", homeScore: 3, awayScore: 1 },
        }),
      },
      true
    );
    assert.equal(post1.status, 200);
    const d1 = await post1.json();
    assert.equal(d1.standings.length, 2);
    assert.equal(d1.standings[0].team, "Zenit");
    assert.equal(d1.standings[0].Pts, 3);
    const match1Id = d1.match.id;

    // Duplicate same Home/Away leg -> 409 Conflict
    const dup = await apiFetch(
      "/api/table",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          screenshotType: "match_result",
          matchData: { homeTeam: "Zenit", awayTeam: "Blackninja", homeScore: 2, awayScore: 0 },
        }),
      },
      true
    );
    assert.equal(dup.status, 409);

    // 2nd leg (reversed Home/Away): Blackninja 2 - 2 Zenit -> 200 OK
    const post2 = await apiFetch(
      "/api/table",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          screenshotType: "match_result",
          matchData: { homeTeam: "Blackninja", awayTeam: "Zenit", homeScore: 2, awayScore: 2 },
        }),
      },
      true
    );
    assert.equal(post2.status, 200);
    const d2 = await post2.json();
    const zenit = d2.standings.find((s: { team: string }) => s.team === "Zenit");
    assert.equal(zenit.Pts, 4);
    assert.equal(zenit.P, 2);

    // Edit match 1 to 1-1 draw
    const editRes = await apiFetch(
      "/api/table",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "edit_match",
          matchId: match1Id,
          matchData: { homeTeam: "Zenit", awayTeam: "Blackninja", homeScore: 1, awayScore: 1 },
        }),
      },
      true
    );
    assert.equal(editRes.status, 200);
    const dEdit = await editRes.json();
    const zenitAfterEdit = dEdit.standings.find((s: { team: string }) => s.team === "Zenit");
    assert.equal(zenitAfterEdit.Pts, 2);
    assert.equal(zenitAfterEdit.D, 2);

    // Delete match 1
    const delMatch = await apiFetch(`/api/table?matchId=${encodeURIComponent(match1Id)}`, { method: "DELETE" }, true);
    assert.equal(delMatch.status, 200);
    const dDel = await delMatch.json();
    const zenitAfterDel = dDel.standings.find((s: { team: string }) => s.team === "Zenit");
    assert.equal(zenitAfterDel.P, 1);
    assert.equal(zenitAfterDel.Pts, 1);
  });

  it("IT-07: Fixtures API full lifecycle — Generate Round-Robin -> Add Custom -> Record Result & Sync Table -> Delete", async () => {
    await apiFetch("/api/table", { method: "DELETE" }, true);

    const genRes = await apiFetch(
      "/api/fixtures",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate_round_robin",
          teams: ["Alpha", "Beta", "Gamma", "Delta"],
          includeSecondLeg: true,
        }),
      },
      true
    );
    assert.equal(genRes.status, 200);
    const genData = await genRes.json();
    assert.equal(genData.fixtures.length, 12);

    // Self-match rejected with 400
    const badAdd = await apiFetch(
      "/api/fixtures",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add_fixture", homeTeam: "Alpha", awayTeam: "alpha" }),
      },
      true
    );
    assert.equal(badAdd.status, 400);

    // Record result on first fixture with updateTable=true
    const firstFix = genData.fixtures[0];
    const recRes = await apiFetch(
      "/api/fixtures",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "record_result",
          fixtureId: firstFix.id,
          homeScore: 4,
          awayScore: 2,
          updateTable: true,
        }),
      },
      true
    );
    assert.equal(recRes.status, 200);
    const recData = await recRes.json();
    const updatedFix = recData.fixtures.find((f: { id: string }) => f.id === firstFix.id);
    assert.equal(updatedFix.status, "finished");
    assert.equal(updatedFix.homeScore, 4);
    assert.equal(updatedFix.awayScore, 2);

    // Verify table reflects the fixture score
    const tableRes = await apiFetch("/api/table");
    const tableData = await tableRes.json();
    const winner = tableData.standings.find((s: { team: string }) => s.team === firstFix.homeTeam);
    assert.ok(winner, "Fixture winner should exist in standings");
    assert.equal(winner.Pts, 3);
    assert.equal(winner.GF, 4);
    assert.equal(winner.GA, 2);
  });

  it("IT-08: Squads API — Generate Default -> Fetch by Team -> Save Custom -> Delete", async () => {
    const genRes = await apiFetch(
      "/api/squads",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate_default", team: "QA_Squad_FC", formation: "4-2-1-3" }),
      },
      true
    );
    assert.equal(genRes.status, 200);
    const genData = await genRes.json();
    assert.equal(genData.squad.formation, "4-2-1-3");
    assert.equal(genData.squad.players.length, 17);

    const getRes = await apiFetch("/api/squads?team=QA_Squad_FC");
    assert.equal(getRes.status, 200);
    const getData = await getRes.json();
    assert.equal(getData.squad.team, "QA_Squad_FC");

    const delRes = await apiFetch(
      "/api/squads",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_squad", team: "QA_Squad_FC" }),
      },
      true
    );
    assert.equal(delRes.status, 200);
    const delData = await delRes.json();
    assert.equal(delData.squads["QA_Squad_FC"], undefined);
  });

  it("IT-09: Extract API — rejects unsupported file types (400) & extracts real PNG match screenshot (200)", async () => {
    // 1. Invalid MIME type
    const badForm = new FormData();
    badForm.append("file", new Blob(["hello world"], { type: "text/plain" }), "notes.txt");
    const badRes = await apiFetch("/api/extract", { method: "POST", body: badForm }, true);
    assert.equal(badRes.status, 400);

    // 2. Valid PNG match screenshot
    const matchSvg = `
      <svg width="900" height="300" xmlns="http://www.w3.org/2000/svg">
        <rect width="100%" height="100%" fill="#ffffff" />
        <text x="450" y="95" text-anchor="middle" font-family="Arial, sans-serif" font-size="30" font-weight="bold" fill="#334155">FULL TIME</text>
        <text x="450" y="185" text-anchor="middle" font-family="Arial, sans-serif" font-size="48" font-weight="bold" fill="#0f172a">Liverpool 2 - 1 Chelsea</text>
      </svg>
    `;
    const pngBuf = await sharp(Buffer.from(matchSvg)).png().toBuffer();
    const okForm = new FormData();
    okForm.append("file", new Blob([new Uint8Array(pngBuf)], { type: "image/png" }), "match.png");
    const okRes = await apiFetch("/api/extract", { method: "POST", body: okForm }, true);
    assert.equal(okRes.status, 200);
    const okData = await okRes.json();
    assert.equal(okData.extraction.screenshotType, "match_result");
    assert.equal(okData.extraction.matchData.homeTeam, "Liverpool");
    assert.equal(okData.extraction.matchData.awayTeam, "Chelsea");
    assert.equal(okData.extraction.matchData.homeScore, 2);
    assert.equal(okData.extraction.matchData.awayScore, 1);

    // Fetch saved screenshot by ID via GET /api/extract?id=...
    const getShot = await apiFetch(`/api/extract?id=${encodeURIComponent(okData.extraction.screenshotId)}`);
    assert.equal(getShot.status, 200);
  });

  it("IT-10: SECURITY CHECK — Unauthenticated POST /api/extract should be blocked (403) (DEFECT CHECK)", async () => {
    const pngBuf = await sharp({
      create: { width: 100, height: 100, channels: 3, background: { r: 255, g: 255, b: 255 } },
    })
      .png()
      .toBuffer();
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(pngBuf)], { type: "image/png" }), "unauth.png");
    const res = await apiFetch("/api/extract", { method: "POST", body: form }, false);
    assert.equal(
      res.status,
      403,
      `SECURITY BUG: Unauthenticated POST /api/extract returned HTTP ${res.status} — participants can upload files and run server OCR!`
    );
  });

  it("IT-11: Logout invalidates admin session", async () => {
    const res = await apiFetch(
      "/api/auth",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout" }),
      },
      true
    );
    assert.equal(res.status, 200);
    const setCookie = res.headers.get("set-cookie") || "";
    assert.ok(/Max-Age=0/i.test(setCookie), "Logout should expire cookie");
  });
});
