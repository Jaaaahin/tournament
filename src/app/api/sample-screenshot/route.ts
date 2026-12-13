import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";

/**
 * Generates realistic eFootball Full Time Match Statistics screenshots or Points Table PNGs
 * so users can test the eFootball OCR upload workflow immediately.
 */
export async function GET(request: NextRequest) {
  const type = request.nextUrl.searchParams.get("type") || "table";

  if (type === "match") {
    const home = request.nextUrl.searchParams.get("home") || "Zenit";
    const away = request.nextUrl.searchParams.get("away") || "Blackninja";
    const hs = request.nextUrl.searchParams.get("hs") || "3";
    const as = request.nextUrl.searchParams.get("as") || "1";

    const svg = `
      <svg width="1024" height="462" xmlns="http://www.w3.org/2000/svg">
        <!-- Stadium / Pitch Backdrop -->
        <rect width="1024" height="462" fill="#091428" />
        <!-- Scoreboard Dark Blue Header Bar -->
        <rect x="12" y="66" width="1000" height="40" fill="#02085a" />
        <!-- Home Team Name (Neon Yellow on Dark Blue) -->
        <text x="430" y="95" font-family="Arial, Helvetica, sans-serif" font-size="27" font-weight="bold" fill="#eefc00" text-anchor="end">
          ${home}
        </text>
        <!-- Left Neon Yellow Score Box -->
        <rect x="454" y="69" width="36" height="34" fill="#eefc00" />
        <text x="472" y="95" font-family="Arial, Helvetica, sans-serif" font-size="25" font-weight="bold" fill="#02085a" text-anchor="middle">
          ${hs}
        </text>
        <!-- Center eFootball Emblem -->
        <circle cx="512" cy="86" r="13" fill="none" stroke="#eefc00" stroke-width="3" />
        <line x1="503" y1="86" x2="521" y2="86" stroke="#eefc00" stroke-width="3" />
        <!-- Right Neon Yellow Score Box -->
        <rect x="530" y="69" width="36" height="34" fill="#eefc00" />
        <text x="548" y="95" font-family="Arial, Helvetica, sans-serif" font-size="25" font-weight="bold" fill="#02085a" text-anchor="middle">
          ${as}
        </text>
        <!-- Away Team Name (Neon Yellow on Dark Blue) -->
        <text x="592" y="95" font-family="Arial, Helvetica, sans-serif" font-size="27" font-weight="bold" fill="#eefc00" text-anchor="start">
          ${away}
        </text>
        <!-- Full Time Neon Yellow Strip -->
        <rect x="12" y="106" width="1000" height="20" fill="#eefc00" />
        <text x="512" y="121" font-family="Arial, Helvetica, sans-serif" font-size="14" font-weight="bold" fill="#02085a" text-anchor="middle">
          Full Time
        </text>
        <!-- Match Stats Center Table -->
        <rect x="346" y="126" width="332" height="260" fill="#02085a" />
        <g font-family="Arial, Helvetica, sans-serif" font-size="14" font-weight="bold" fill="#ffffff" text-anchor="middle">
          <text x="390" y="145">63%</text><text x="512" y="145" fill="#eefc00">Possession</text><text x="634" y="145">37%</text>
          <text x="390" y="170">6</text><text x="512" y="170" fill="#eefc00">Shots</text><text x="634" y="170">2</text>
          <text x="390" y="195">6</text><text x="512" y="195" fill="#eefc00">Shots on Target</text><text x="634" y="195">2</text>
          <text x="390" y="220">114</text><text x="512" y="220" fill="#eefc00">Passes</text><text x="634" y="220">95</text>
          <text x="390" y="245">94</text><text x="512" y="245" fill="#eefc00">Successful Passes</text><text x="634" y="245">71</text>
        </g>
      </svg>
    `;

    const pngBuffer = await sharp(Buffer.from(svg)).png().toBuffer();
    return new NextResponse(new Uint8Array(pngBuffer), {
      headers: {
        "Content-Type": "image/png",
        "Content-Disposition": 'inline; filename="efootball-match-result.png"',
      },
    });
  }

  const svg = `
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

  const pngBuffer = await sharp(Buffer.from(svg)).png().toBuffer();
  return new NextResponse(new Uint8Array(pngBuffer), {
    headers: {
      "Content-Type": "image/png",
      "Content-Disposition": 'inline; filename="sample-points-table.png"',
    },
  });
}
