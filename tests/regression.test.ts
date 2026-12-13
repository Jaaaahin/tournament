import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

import { extractDataFromImageBuffer, analyzeEfootballScoreboard } from "../src/lib/ocr-extractor.ts";
import { getAdminCookieHeader, ADMIN_PASSWORD } from "../src/lib/admin-auth.ts";

describe("REGRESSION: Critical User Requirements & Past Bug Fixes", () => {
  it("REG-01: Branding regression — 'Blundersliga' present in layout, navbar, and static background asset exists", () => {
    const layout = fs.readFileSync(path.join(process.cwd(), "src/app/layout.tsx"), "utf8");
    const navbar = fs.readFileSync(path.join(process.cwd(), "src/components/Navbar.tsx"), "utf8");
    assert.ok(layout.includes('title: "Blundersliga"'), "Layout title must be Blundersliga");
    assert.ok(layout.includes("Blundersliga &bull;"), "Footer must reference Blundersliga");
    assert.ok(navbar.includes("Blunders") && navbar.includes("liga"), "Navbar must show Blundersliga brand");
    assert.ok(
      fs.existsSync(path.join(process.cwd(), "public/blundersliga-founder.jpg")),
      "Background image public/blundersliga-founder.jpg must exist"
    );
  });

  it("REG-02: Admin auth password is '123jahin' and cookie sets HttpOnly + SameSite=Lax", () => {
    assert.equal(ADMIN_PASSWORD, "123jahin");
    const loginCookie = getAdminCookieHeader(false);
    assert.ok(loginCookie.includes("HttpOnly"));
    assert.ok(loginCookie.includes("SameSite=Lax"));
    assert.ok(loginCookie.includes("Max-Age=2592000"));
    const logoutCookie = getAdminCookieHeader(true);
    assert.ok(logoutCookie.includes("Max-Age=0"));
  });

  it("REG-03: Offline Tesseract asset eng.traineddata is bundled in public/ and root for Vercel serverless", () => {
    assert.ok(
      fs.existsSync(path.join(process.cwd(), "public/eng.traineddata")),
      "public/eng.traineddata missing — Vercel OCR will hang downloading traineddata"
    );
    const nextConfig = fs.readFileSync(path.join(process.cwd(), "next.config.ts"), "utf8");
    assert.ok(
      nextConfig.includes("outputFileTracingIncludes") && nextConfig.includes("eng.traineddata"),
      "next.config.ts must trace eng.traineddata into serverless bundle"
    );
    const extractRoute = fs.readFileSync(path.join(process.cwd(), "src/app/api/extract/route.ts"), "utf8");
    assert.ok(
      extractRoute.includes("maxDuration = 60"),
      "/api/extract must export maxDuration = 60 to prevent Vercel 10s timeout"
    );
  });

  it("REG-04: Real eFootball screenshot extracts 'Zenit 3 - 1 Blackninja' offline in <3s", async () => {
    const samplePath =
      "C:/Users/Jahin/.gemini/antigravity/brain/59f7a595-7ac9-4e7d-837a-a872fee7cce0/.user_uploaded/media_1793287443100_bbd3f2c3.jpg";
    assert.ok(fs.existsSync(samplePath), "Reference eFootball screenshot must exist");
    const buf = fs.readFileSync(samplePath);
    const start = Date.now();
    const res = await extractDataFromImageBuffer(buf, "image/jpeg", ["Zenit", "Blackninja"]);
    const elapsed = Date.now() - start;

    assert.equal(res.screenshotType, "match_result");
    assert.equal(res.matchData?.homeTeam, "Zenit");
    assert.equal(res.matchData?.awayTeam, "Blackninja");
    assert.equal(res.matchData?.homeScore, 3);
    assert.equal(res.matchData?.awayScore, 1);
    assert.ok(elapsed < 3000, `Expected <3000ms offline extraction, took ${elapsed}ms`);
  });

  it("REG-05: Synthetic eFootball scoreboard SVG extraction (REGRESSION DEFECT CHECK)", async () => {
    const svg = `
      <svg width="1024" height="462" xmlns="http://www.w3.org/2000/svg">
        <rect width="1024" height="462" fill="#091428" />
        <rect x="12" y="66" width="1000" height="40" fill="#02085a" />
        <text x="430" y="95" font-family="Arial, Helvetica, sans-serif" font-size="27" font-weight="bold" fill="#eefc00" text-anchor="end">Blackninja</text>
        <rect x="454" y="69" width="36" height="34" fill="#eefc00" />
        <text x="472" y="95" font-family="Arial, Helvetica, sans-serif" font-size="25" font-weight="bold" fill="#02085a" text-anchor="middle">2</text>
        <circle cx="512" cy="86" r="13" fill="none" stroke="#eefc00" stroke-width="3" />
        <line x1="503" y1="86" x2="521" y2="86" stroke="#eefc00" stroke-width="3" />
        <rect x="530" y="69" width="36" height="34" fill="#eefc00" />
        <text x="548" y="95" font-family="Arial, Helvetica, sans-serif" font-size="25" font-weight="bold" fill="#02085a" text-anchor="middle">0</text>
        <text x="592" y="95" font-family="Arial, Helvetica, sans-serif" font-size="27" font-weight="bold" fill="#eefc00" text-anchor="start">Arsenal</text>
        <rect x="12" y="106" width="1000" height="20" fill="#eefc00" />
        <text x="512" y="121" font-family="Arial, Helvetica, sans-serif" font-size="14" font-weight="bold" fill="#02085a" text-anchor="middle">Full Time</text>
      </svg>
    `;
    const buf = await sharp(Buffer.from(svg)).png().toBuffer();
    const analysis = await analyzeEfootballScoreboard(buf);
    assert.ok(analysis, "analyzeEfootballScoreboard should detect scoreboard");
    const res = await extractDataFromImageBuffer(buf, "image/png");
    assert.equal(res.screenshotType, "match_result", "Should classify as match_result");
    assert.equal(res.matchData?.homeTeam, "Blackninja");
    assert.equal(res.matchData?.awayTeam, "Arsenal");
    assert.equal(res.matchData?.homeScore, 2);
    assert.equal(res.matchData?.awayScore, 0);
  });

  it("REG-06: Admin cookie token uses Secure flag in production (SECURITY CHECK)", () => {
    const cookie = getAdminCookieHeader(false);
    assert.ok(
      /;\s*Secure\b/i.test(cookie),
      "SECURITY RECOMMENDATION: Admin session cookie lacks 'Secure' flag (sent over HTTP if downgraded) and uses a static hardcoded secret string"
    );
  });
});
