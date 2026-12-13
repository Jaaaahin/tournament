import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import {
  getAuthenticatedManagerTeam,
  getEffectivePinForTeam,
  getManagerCookieHeader,
} from "@/lib/manager-auth";
import { getPersistentStore, savePersistentStore } from "@/lib/persistent-store";
import { fetchBlundersligaSheetSquads } from "@/lib/sheet-squads";
import { normKey } from "@/lib/transfer-engine";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [managerTeam, isAdmin, store, sheetData] = await Promise.all([
      getAuthenticatedManagerTeam(),
      isAdminAuthenticated(),
      getPersistentStore(),
      fetchBlundersligaSheetSquads(false).catch(() => null),
    ]);

    const teamNames = (sheetData?.teams ?? []).map((t) => t.team);

    // Only Admin can view the full list of Manager Account PINs
    const accounts = isAdmin
      ? teamNames.map((team) => ({
          team,
          pin: getEffectivePinForTeam(team, store.managerPins),
        }))
      : undefined;

    return NextResponse.json({
      managerTeam,
      teams: teamNames,
      accounts,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load manager session.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const action = body.action as
      | "login"
      | "logout"
      | "update_pin"
      | "change_own_pin"
      | undefined;

    if (action === "logout") {
      const response = NextResponse.json({
        success: true,
        managerTeam: null,
        message: "ম্যানেজার অ্যাকাউন্ট থেকে লগআউট হয়েছে।",
      });
      response.headers.set("Set-Cookie", getManagerCookieHeader(null));
      return response;
    }

    // Admin can customize/reset any manager's account PIN
    if (action === "update_pin") {
      const isAdmin = await isAdminAuthenticated();
      if (!isAdmin) {
        return NextResponse.json(
          { error: "শুধুমাত্র অ্যাডমিন ম্যানেজার অ্যাকাউন্টের পাসওয়ার্ড পরিবর্তন করতে পারবেন।" },
          { status: 403 }
        );
      }

      const team = String(body.team ?? "").trim();
      const newPin = String(body.pin ?? "").trim();
      if (!team || newPin.length < 3) {
        return NextResponse.json(
          { error: "দলের নাম এবং কমপক্ষে ৩ অক্ষরের পাসওয়ার্ড/পিন দিন।" },
          { status: 400 }
        );
      }

      const store = await getPersistentStore();
      const nextPins = { ...(store.managerPins ?? {}), [normKey(team)]: newPin };
      await savePersistentStore({ managerPins: nextPins });

      return NextResponse.json({
        success: true,
        message: `${team} অ্যাকাউন্টের নতুন পাসওয়ার্ড সেভ হয়েছে!`,
      });
    }

    // Logged-in Manager can change their own account PIN
    if (action === "change_own_pin") {
      const authenticatedTeam = await getAuthenticatedManagerTeam();
      if (!authenticatedTeam) {
        return NextResponse.json(
          { error: "পিন পরিবর্তন করতে আগে আপনার অ্যাকাউন্টে লগইন করুন।" },
          { status: 401 }
        );
      }

      const currentPin = String(body.currentPin ?? "").trim();
      const newPin = String(body.newPin ?? "").trim();

      if (!currentPin || newPin.length < 3) {
        return NextResponse.json(
          { error: "বর্তমান PIN এবং কমপক্ষে ৩ অক্ষরের নতুন PIN দিন।" },
          { status: 400 }
        );
      }

      const store = await getPersistentStore();
      const expectedPin = getEffectivePinForTeam(
        authenticatedTeam,
        store.managerPins
      );
      if (currentPin.toLowerCase() !== expectedPin.toLowerCase()) {
        return NextResponse.json(
          { error: "বর্তমান PIN সঠিক নয়।" },
          { status: 401 }
        );
      }

      const nextPins = {
        ...(store.managerPins ?? {}),
        [normKey(authenticatedTeam)]: newPin,
      };
      await savePersistentStore({ managerPins: nextPins });

      return NextResponse.json({
        success: true,
        message: `${authenticatedTeam} অ্যাকাউন্টের নতুন PIN সফলভাবে সেভ হয়েছে!`,
      });
    }

    // Manager Account Login
    const requestedTeam = String(body.team ?? "").trim();
    const providedPin = String(body.pin ?? "").trim();

    if (!requestedTeam || !providedPin) {
      return NextResponse.json(
        { error: "আপনার দল এবং অ্যাকাউন্ট পাসওয়ার্ড/পিন দিন।" },
        { status: 400 }
      );
    }

    const [store, sheetData] = await Promise.all([
      getPersistentStore(),
      fetchBlundersligaSheetSquads(false),
    ]);

    const matchedTeam = sheetData.teams.find(
      (t) => normKey(t.team) === normKey(requestedTeam)
    );
    if (!matchedTeam) {
      return NextResponse.json(
        { error: "এই নামের কোনো দল স্কোয়াড শিটে পাওয়া যায়নি।" },
        { status: 404 }
      );
    }

    const expectedPin = getEffectivePinForTeam(matchedTeam.team, store.managerPins);
    if (providedPin.toLowerCase() !== expectedPin.toLowerCase()) {
      return NextResponse.json(
        { error: "ভুল পাসওয়ার্ড/পিন! অ্যাডমিনের দেওয়া আপনার দলের পিন দিয়ে লগইন করুন।" },
        { status: 401 }
      );
    }

    const response = NextResponse.json({
      success: true,
      managerTeam: matchedTeam.team,
      message: `${matchedTeam.team} অ্যাকাউন্টে সফলভাবে লগইন হয়েছে!`,
    });
    response.headers.set("Set-Cookie", getManagerCookieHeader(matchedTeam.team));
    return response;
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Manager authentication failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
