import { NextRequest, NextResponse } from "next/server";
import { getPersistentStore, savePersistentStore } from "@/lib/persistent-store";
import { generateRoundRobinFixtures } from "@/lib/fixture-engine";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { getStandingsState, confirmMatchResultExtraction } from "@/lib/supabase-server";
import { normalizeTeamName } from "@/lib/table-engine";
import { FixtureRecord } from "@/lib/types";

export async function GET() {
  try {
    const store = await getPersistentStore();
    const liveState = await getStandingsState().catch(() => null);

    return NextResponse.json({
      fixtures: store.fixtures,
      standings: liveState?.standings?.length ? liveState.standings : store.standings,
      teamLogos: liveState?.teamLogos ? { ...store.teamLogos, ...liveState.teamLogos } : store.teamLogos,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load fixtures";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const action = body.action as
      | "sync_backup"
      | "generate_round_robin"
      | "add_fixture"
      | "record_result"
      | "update_fixture"
      | "delete_fixture"
      | "clear_all";

    const isAdmin = await isAdminAuthenticated();
    if (!isAdmin) {
      return NextResponse.json(
        { error: "শুধুমাত্র অ্যাডমিন ফিক্সচার তৈরি বা পরিবর্তন করতে পারবেন।" },
        { status: 403 }
      );
    }

    const store = await getPersistentStore();

    // Auto-sync re-hydration from persistent client storage if server cache is empty (admin-only)
    if (action === "sync_backup") {
      if (Array.isArray(body.fixtures) && body.fixtures.length > 0 && store.fixtures.length === 0) {
        const updatedStore = await savePersistentStore({ fixtures: body.fixtures });
        return NextResponse.json({
          message: "Fixtures re-hydrated from persistent client storage",
          fixtures: updatedStore.fixtures,
        });
      }
      return NextResponse.json({ fixtures: store.fixtures });
    }
    const liveState = await getStandingsState().catch(() => null);
    const availableStandings = liveState?.standings?.length ? liveState.standings : store.standings;

    if (action === "generate_round_robin") {
      const teams =
        Array.isArray(body.teams) && body.teams.length > 0
          ? body.teams
          : availableStandings.map((s) => s.team);

      if (teams.length < 2) {
        return NextResponse.json(
          { error: "ফিক্সচার তৈরি করতে কমপক্ষে ২টি দলের নাম প্রয়োজন।" },
          { status: 400 }
        );
      }

      const includeSecondLeg = body.includeSecondLeg !== false;
      const generated = generateRoundRobinFixtures(teams, { includeSecondLeg });
      const updatedStore = await savePersistentStore({ fixtures: generated });

      return NextResponse.json({
        message: `${teams.length}টি দলের জন্য মোট ${generated.length}টি ফিক্সচার (${
          includeSecondLeg ? "Home & Away 1st ও 2nd Leg" : "Single Round-Robin"
        }) সফলভাবে তৈরি হয়েছে!`,
        fixtures: updatedStore.fixtures,
      });
    }

    if (action === "add_fixture") {
      const homeTeam = (body.homeTeam || "").trim();
      const awayTeam = (body.awayTeam || "").trim();

      if (!homeTeam || !awayTeam) {
        return NextResponse.json(
          { error: "Home Team এবং Away Team উভয় দলের নামই আবশ্যক।" },
          { status: 400 }
        );
      }

      if (normalizeTeamName(homeTeam) === normalizeTeamName(awayTeam)) {
        return NextResponse.json(
          { error: "একটি দল নিজের বিপক্ষেই খেলতে পারে না।" },
          { status: 400 }
        );
      }

      const matchday = Math.max(1, Math.trunc(Number(body.matchday) || 1));
      const leg = body.leg === 2 ? 2 : 1;

      const newFixture: FixtureRecord = {
        id: `fix-custom-${Date.now()}-${normalizeTeamName(homeTeam)}-vs-${normalizeTeamName(awayTeam)}`,
        matchday,
        leg,
        homeTeam,
        awayTeam,
        scheduledAt: body.scheduledAt || null,
        homeScore: null,
        awayScore: null,
        status: "scheduled",
        createdAt: new Date().toISOString(),
      };

      const nextFixtures = [...store.fixtures, newFixture];
      const updatedStore = await savePersistentStore({ fixtures: nextFixtures });

      return NextResponse.json({
        message: `${homeTeam} বনাম ${awayTeam} ফিক্সচারটি সফলভাবে যোগ হয়েছে!`,
        fixtures: updatedStore.fixtures,
      });
    }

    if (action === "record_result") {
      const fixtureId = body.fixtureId as string;
      const rawHome = body.homeScore;
      const rawAway = body.awayScore;
      const homeNum = typeof rawHome === "string" && rawHome.trim() === "" ? NaN : Number(rawHome);
      const awayNum = typeof rawAway === "string" && rawAway.trim() === "" ? NaN : Number(rawAway);

      if (
        rawHome === null ||
        rawHome === undefined ||
        rawAway === null ||
        rawAway === undefined ||
        !Number.isInteger(homeNum) ||
        homeNum < 0 ||
        !Number.isInteger(awayNum) ||
        awayNum < 0
      ) {
        return NextResponse.json(
          { error: "স্কোর অবশ্যই ০ বা তার বেশি পূর্ণসংখ্যা হতে হবে।" },
          { status: 400 }
        );
      }

      const homeScore = homeNum;
      const awayScore = awayNum;
      const updateTable = Boolean(body.updateTable);

      const target = store.fixtures.find((f) => f.id === fixtureId);
      if (!target) {
        return NextResponse.json({ error: "Fixture not found" }, { status: 404 });
      }

      let tableUpdateNote = "";
      if (updateTable) {
        try {
          await confirmMatchResultExtraction({
            homeTeam: target.homeTeam,
            awayTeam: target.awayTeam,
            homeScore,
            awayScore,
          });
          tableUpdateNote = " এবং পয়েন্ট টেবিলে ফলাফল স্বয়ংক্রিয়ভাবে যোগ হয়েছে";
        } catch (tableErr) {
          const errMsg =
            tableErr instanceof Error ? tableErr.message : "Could not update points table.";
          return NextResponse.json(
            {
              error: `পয়েন্ট টেবিল আপডেট করা যায়নি (${errMsg})। আগে থেকে ম্যাচটি রেকর্ড করা থাকলে Points Table থেকে এডিট করুন অথবা "পয়েন্ট টেবিলে যোগ করুন" আনচেক করে সেভ করুন।`,
            },
            { status: 409 }
          );
        }
      }

      const nextFixtures = store.fixtures.map((f) =>
        f.id === fixtureId
          ? {
              ...f,
              homeScore,
              awayScore,
              status: "finished" as const,
            }
          : f
      );

      const updatedStore = await savePersistentStore({ fixtures: nextFixtures });

      return NextResponse.json({
        message: `ম্যাচ রেজাল্ট (${target.homeTeam} ${homeScore} - ${awayScore} ${target.awayTeam}) সেভ হয়েছে${tableUpdateNote}!`,
        fixtures: updatedStore.fixtures,
      });
    }

    if (action === "update_fixture") {
      const fixture = body.fixture as FixtureRecord;
      if (!fixture || !fixture.id) {
        return NextResponse.json({ error: "Invalid fixture data" }, { status: 400 });
      }

      const idx = store.fixtures.findIndex((f) => f.id === fixture.id);
      let nextFixtures = [...store.fixtures];

      if (idx !== -1) {
        nextFixtures[idx] = { ...nextFixtures[idx], ...fixture };
      } else {
        nextFixtures.push(fixture);
      }

      const updatedStore = await savePersistentStore({ fixtures: nextFixtures });
      return NextResponse.json({
        message: "Fixture updated successfully",
        fixtures: updatedStore.fixtures,
      });
    }

    if (action === "delete_fixture") {
      const fixtureId = body.fixtureId as string;
      const nextFixtures = store.fixtures.filter((f) => f.id !== fixtureId);
      const updatedStore = await savePersistentStore({ fixtures: nextFixtures });
      return NextResponse.json({
        message: "Fixture deleted",
        fixtures: updatedStore.fixtures,
      });
    }

    if (action === "clear_all") {
      const updatedStore = await savePersistentStore({ fixtures: [] });
      return NextResponse.json({
        message: "সব ফিক্সচার মুছে ফেলা হয়েছে।",
        fixtures: updatedStore.fixtures,
      });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to process fixtures";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
