import { NextRequest, NextResponse } from "next/server";
import { fetchBlundersligaSheetSquads } from "@/lib/sheet-squads";
import { getPersistentStore } from "@/lib/persistent-store";
import { applyTransactionsToSheetSquads } from "@/lib/transfer-engine";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const forceRefresh = request.nextUrl.searchParams.get("refresh") === "1";
    const [sheetData, store] = await Promise.all([
      fetchBlundersligaSheetSquads(forceRefresh),
      getPersistentStore(),
    ]);

    const { teams, allPlayers, wallets } = applyTransactionsToSheetSquads(
      sheetData,
      store.walletTransactions ?? []
    );

    return NextResponse.json({
      sheetUrl: sheetData.sheetUrl,
      fetchedAt: sheetData.fetchedAt,
      teams,
      allPlayers,
      wallets,
      transactionCount: (store.walletTransactions ?? []).length,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load Google Sheet squads.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
