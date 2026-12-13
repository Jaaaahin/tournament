import { NextRequest, NextResponse } from "next/server";
import { ADMIN_PASSWORD, getAdminCookieHeader, isAdminAuthenticated } from "@/lib/admin-auth";

export async function GET() {
  const isAdmin = await isAdminAuthenticated();
  return NextResponse.json({ isAdmin });
}

export async function POST(request: NextRequest) {
  try {
    const { password, action } = await request.json();

    if (action === "logout") {
      const response = NextResponse.json({ success: true, isAdmin: false });
      response.headers.set("Set-Cookie", getAdminCookieHeader(true));
      return response;
    }

    if (password === ADMIN_PASSWORD) {
      const response = NextResponse.json({ success: true, isAdmin: true });
      response.headers.set("Set-Cookie", getAdminCookieHeader(false));
      return response;
    }

    return NextResponse.json(
      { error: "ভুল পাসওয়ার্ড! অ্যাডমিন পাসওয়ার্ড দিয়ে চেষ্টা করুন।" },
      { status: 401 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Authentication error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
