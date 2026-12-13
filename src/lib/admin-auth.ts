import { cookies } from "next/headers";

const ADMIN_COOKIE_NAME = "blundersliga_admin_token";
// Default master admin password requested by user
export const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "123jahin";

// Session token derived from env secret when configured
const SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET || "blundersliga_admin_auth_token_secret_123jahin";

export async function isAdminAuthenticated(): Promise<boolean> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
    return token === SESSION_SECRET;
  } catch {
    return false;
  }
}

export function getAdminCookieHeader(logout = false) {
  if (logout) {
    return `${ADMIN_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
  }
  // Keep admin logged in for 30 days
  return `${ADMIN_COOKIE_NAME}=${SESSION_SECRET}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}`;
}
