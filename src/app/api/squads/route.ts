import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { getPersistentStore, savePersistentStore } from "@/lib/persistent-store";
import { getStandingsState, getTeamLogos } from "@/lib/supabase-server";
import { TeamSquad } from "@/lib/types";
import { generateDefaultSquad } from "@/lib/formation-presets";

export async function GET(request: NextRequest) {
  try {
    const store = await getPersistentStore();
    const standingsState = await getStandingsState();
    const teamLogos = await getTeamLogos();

    const teamParam = request.nextUrl.searchParams.get("team");

    const squads: Record<string, TeamSquad> = store.squads || {};

    if (teamParam) {
      const targetSquad = squads[teamParam] || null;
      return NextResponse.json({
        squad: targetSquad,
        squads,
        standings: standingsState.standings,
        teamLogos: { ...store.teamLogos, ...teamLogos },
      });
    }

    return NextResponse.json({
      squads,
      standings: standingsState.standings,
      teamLogos: { ...store.teamLogos, ...teamLogos },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Error loading squads";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const action = body.action as string;

    // All squad mutation actions (including backup re-hydration) require Admin authentication
    const isAdmin = await isAdminAuthenticated();
    if (!isAdmin) {
      return NextResponse.json(
        { error: "শুধুমাত্র অ্যাডমিন স্কোয়াড পরিবর্তন বা সেভ করতে পারবেন।" },
        { status: 403 }
      );
    }

    // 1. Auto-hydration on cold starts (admin-only, never overwrites existing server squads)
    if (action === "sync_backup") {
      const incomingSquads = body.squads as Record<string, TeamSquad> | undefined;
      if (incomingSquads && typeof incomingSquads === "object") {
        const currentStore = await getPersistentStore();
        const existingSquads = currentStore.squads || {};
        if (Object.keys(existingSquads).length === 0) {
          await savePersistentStore({ squads: incomingSquads });
          return NextResponse.json({
            message: "Squads synchronized successfully.",
            squads: incomingSquads,
          });
        }
        return NextResponse.json({
          message: "Server squads already populated.",
          squads: existingSquads,
        });
      }
      return NextResponse.json({ message: "No squads provided" });
    }

    const currentStore = await getPersistentStore();
    const squads = { ...(currentStore.squads || {}) };

    if (action === "save_squad") {
      const team = (body.team as string)?.trim();
      const squad = body.squad as TeamSquad;

      if (!team || !squad) {
        return NextResponse.json(
          { error: "দলের নাম এবং স্কোয়াড তথ্য প্রদান করুন।" },
          { status: 400 }
        );
      }

      squad.team = team;
      squad.updatedAt = new Date().toISOString();
      squads[team] = squad;

      await savePersistentStore({ squads });

      return NextResponse.json({
        message: `"${team}" এর স্কোয়াড সফলভাবে সংরক্ষিত হয়েছে।`,
        squad,
        squads,
      });
    }

    if (action === "generate_default") {
      const team = (body.team as string)?.trim();
      const formation = (body.formation as string) || "4-3-3";

      if (!team) {
        return NextResponse.json(
          { error: "দলের নাম প্রদান করুন।" },
          { status: 400 }
        );
      }

      const newSquad = generateDefaultSquad(team, formation);
      squads[team] = newSquad;

      await savePersistentStore({ squads });

      return NextResponse.json({
        message: `"${team}" এর জন্য ডিফল্ট স্কোয়াড তৈরি করা হয়েছে।`,
        squad: newSquad,
        squads,
      });
    }

    if (action === "delete_squad") {
      const team = (body.team as string)?.trim();
      if (!team) {
        return NextResponse.json({ error: "দলের নাম দিন।" }, { status: 400 });
      }

      delete squads[team];
      await savePersistentStore({ squads });

      return NextResponse.json({
        message: `"${team}" এর স্কোয়াড মুছে ফেলা হয়েছে।`,
        squads,
      });
    }

    return NextResponse.json({ error: "অজানা অ্যাকশন।" }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Error processing squad request";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
