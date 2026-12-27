import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

const COOKIE = "wl_admin";

function secret() {
  return process.env.CHECKER_ADMIN_PASSWORD?.trim() || "";
}

export function adminConfigured() {
  return secret().length >= 8;
}

export function passwordMatches(value: string) {
  const expected = secret();
  if (!expected) return false;
  const a = Buffer.from(value);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function adminToken() {
  return createHmac("sha256", secret()).update("wl-admin").digest("hex");
}

export function readCookie(request: Request) {
  const raw = request.headers.get("cookie") || "";
  const parts = raw.split(";").map((part) => part.trim());
  for (const part of parts) {
    if (part.startsWith(COOKIE + "=")) return part.slice(COOKIE.length + 1);
  }
  return "";
}

export function isAdmin(request: Request) {
  if (!adminConfigured()) return false;
  const token = readCookie(request);
  const expected = adminToken();
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function adminCookie(secure: boolean) {
  return (
    COOKIE +
    "=" +
    adminToken() +
    "; Path=/; HttpOnly; SameSite=Strict; Max-Age=43200" +
    (secure ? "; Secure" : "")
  );
}

export function clearAdminCookie(secure: boolean) {
  return (
    COOKIE +
    "=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0" +
    (secure ? "; Secure" : "")
  );
}
