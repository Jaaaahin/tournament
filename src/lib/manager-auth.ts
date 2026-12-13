import crypto from "crypto";
import { cookies } from "next/headers";
import { normKey } from "./transfer-engine.ts";

const MANAGER_COOKIE_NAME = "blundersliga_manager_session";
const MANAGER_SECRET =
  process.env.MANAGER_SESSION_SECRET || "blundersliga_manager_hmac_secret_2026";

/**
 * Generates a clean, predictable default PIN for any team when Admin hasn't customized it yet.
 * Example: "MAHDI" -> "mahdi123", "ZENIT | LABIB" -> "zenit123", "DARKCREST FC" -> "darkcrest123"
 */
export function getDefaultPinForTeam(teamName: string): string {
  const firstWord = teamName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)[0];
  return `${firstWord || "team"}123`;
}

export function getEffectivePinForTeam(
  teamName: string,
  customPins?: Record<string, string>
): string {
  const key = normKey(teamName);
  if (customPins) {
    for (const [k, v] of Object.entries(customPins)) {
      if (normKey(k) === key && typeof v === "string" && v.trim()) {
        return v.trim();
      }
    }
  }
  return getDefaultPinForTeam(teamName);
}

function signTeamToken(teamName: string): string {
  const payload = Buffer.from(teamName.trim(), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", MANAGER_SECRET)
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

function verifyTeamToken(token: string | undefined): string | null {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = crypto
    .createHmac("sha256", MANAGER_SECRET)
    .update(payload)
    .digest("base64url");
  if (sig.length !== expected.length) return null;
  const ok = crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  if (!ok) return null;
  try {
    const team = Buffer.from(payload, "base64url").toString("utf8").trim();
    return team || null;
  } catch {
    return null;
  }
}

export async function getAuthenticatedManagerTeam(): Promise<string | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(MANAGER_COOKIE_NAME)?.value;
    return verifyTeamToken(token);
  } catch {
    return null;
  }
}

export function getManagerCookieHeader(teamName: string | null): string {
  if (!teamName) {
    return `${MANAGER_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
  }
  const signed = signTeamToken(teamName);
  return `${MANAGER_COOKIE_NAME}=${signed}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}`;
}
