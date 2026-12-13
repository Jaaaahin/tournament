import { NextRequest, NextResponse } from "next/server";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

import { isAdminAuthenticated } from "@/lib/admin-auth";
import { extractDataFromImageBuffer } from "@/lib/ocr-extractor";
import {
  getScreenshotById,
  getScreenshotsByIds,
  getStandingsState,
  uploadScreenshotAndSaveRecord,
} from "@/lib/supabase-server";
import {
  ExtractedMatchData,
  ExtractedTableRow,
  ExtractionResult,
  UploadedScreenshotRecord,
} from "@/lib/types";

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10MB per image

function mapRecordToExtraction(
  record: UploadedScreenshotRecord
): ExtractionResult & { confirmed: boolean } {
  const payload = record.extractedPayload as {
    confidenceNote?: string;
    unclearFields?: string[];
    matchData?: ExtractedMatchData;
    tableRows?: ExtractedTableRow[];
  };

  return {
    screenshotId: record.id,
    fileName: record.fileName,
    publicUrl: record.publicUrl,
    screenshotType: record.screenshotType,
    extractionEngine:
      (record.extractionEngine as ExtractionResult["extractionEngine"]) ||
      "tesseract-ocr",
    confidenceNote:
      payload.confidenceNote ?? "Loaded from saved screenshot record.",
    unclearFields: Array.isArray(payload.unclearFields)
      ? payload.unclearFields
      : [],
    rawText: record.rawText,
    matchData: payload.matchData,
    tableRows: payload.tableRows,
    confirmed: record.confirmed,
  };
}

export async function GET(request: NextRequest) {
  try {
    const idsParam = request.nextUrl.searchParams.get("ids");
    if (idsParam) {
      const ids = idsParam
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const records = await getScreenshotsByIds(ids);
      if (records.length === 0) {
        return NextResponse.json(
          { error: "No uploaded screenshots found for the requested IDs." },
          { status: 404 }
        );
      }
      const extractions = records.map(mapRecordToExtraction);
      return NextResponse.json({
        extraction: extractions[0],
        extractions,
      });
    }

    const id = request.nextUrl.searchParams.get("id");
    const record = await getScreenshotById(id);

    if (!record) {
      return NextResponse.json(
        { error: "No uploaded screenshot found." },
        { status: 404 }
      );
    }

    const result = mapRecordToExtraction(record);
    return NextResponse.json({
      extraction: result,
      extractions: [result],
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load screenshot data.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const isAdmin = await isAdminAuthenticated();
    if (!isAdmin) {
      return NextResponse.json(
        { error: "শুধুমাত্র অ্যাডমিন স্ক্রিনশট আপলোড ও স্ক্যান করতে পারবেন।" },
        { status: 403 }
      );
    }

    const formData = await request.formData();

    // Support both single "file" and multiple "files" / "file" entries
    const rawEntries = [
      ...formData.getAll("files"),
      ...formData.getAll("file"),
    ];
    const files = rawEntries.filter((entry): entry is File => entry instanceof File);

    if (files.length === 0) {
      return NextResponse.json(
        { error: "Please select at least one valid screenshot image file to upload." },
        { status: 400 }
      );
    }

    for (const file of files) {
      const mimeType = file.type.toLowerCase();
      if (!ALLOWED_MIME_TYPES.has(mimeType)) {
        return NextResponse.json(
          {
            error: `Unsupported image format "${file.type || "unknown"}" for "${file.name}". Please upload JPG, JPEG, PNG, or WebP screenshots.`,
          },
          { status: 400 }
        );
      }

      if (file.size > MAX_FILE_SIZE_BYTES) {
        return NextResponse.json(
          {
            error: `Screenshot "${file.name}" exceeds the 10MB file size limit.`,
          },
          { status: 400 }
        );
      }
    }

    // Collect known teams from client formData + server standings so extraction snaps to existing table teams
    const clientKnownTeamsRaw = formData.get("knownTeams");
    let clientKnownTeams: string[] = [];
    if (typeof clientKnownTeamsRaw === "string" && clientKnownTeamsRaw.trim()) {
      try {
        const parsed = JSON.parse(clientKnownTeamsRaw);
        if (Array.isArray(parsed)) {
          clientKnownTeams = parsed
            .filter((t): t is string => typeof t === "string")
            .map((t) => t.trim())
            .filter(Boolean);
        }
      } catch {
        // Ignore malformed JSON
      }
    }

    let serverKnownTeams: string[] = [];
    try {
      const state = await getStandingsState();
      serverKnownTeams = [
        ...state.standings.map((s) => s.team),
        ...state.recentMatches.flatMap((m) => [m.homeTeam, m.awayTeam]),
      ];
    } catch {
      // Ignore if database not reachable
    }

    const knownTeams = Array.from(
      new Set([...clientKnownTeams, ...serverKnownTeams].filter(Boolean))
    );

    const extractions: ExtractionResult[] = [];

    for (const file of files) {
      const mimeType = file.type.toLowerCase();
      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      // 1. Run Hybrid Vision / Existing-Table extraction on the server
      const extracted = await extractDataFromImageBuffer(
        buffer,
        mimeType,
        knownTeams
      );

      // 2. Persist screenshot in Supabase Storage (or server storage) & record metadata
      const savedRecord = await uploadScreenshotAndSaveRecord({
        buffer,
        fileName: file.name || "screenshot.png",
        mimeType,
        screenshotType: extracted.screenshotType,
        extractionEngine: extracted.extractionEngine,
        rawText: extracted.rawText,
        extractedPayload: {
          confidenceNote: extracted.confidenceNote,
          unclearFields: extracted.unclearFields,
          matchData: extracted.matchData,
          tableRows: extracted.tableRows,
        },
      });

      extractions.push({
        screenshotId: savedRecord.id,
        fileName: savedRecord.fileName,
        publicUrl: savedRecord.publicUrl,
        screenshotType: extracted.screenshotType,
        extractionEngine: extracted.extractionEngine,
        confidenceNote: extracted.confidenceNote,
        unclearFields: extracted.unclearFields,
        rawText: extracted.rawText,
        matchData: extracted.matchData,
        tableRows: extracted.tableRows,
      });
    }

    return NextResponse.json({
      extraction: extractions[0],
      extractions,
    });
  } catch (err) {
    console.error("Screenshot extraction error:", err);
    const message =
      err instanceof Error
        ? err.message
        : "Failed to process the screenshot(s) on the server.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
