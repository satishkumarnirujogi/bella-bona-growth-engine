import { createHash, timingSafeEqual } from "node:crypto";

const digest = (text: string) => createHash("sha256").update(text).digest();
const decode = (authorization: string) => Buffer.from(authorization.slice(6), "base64").toString("utf8");

/** Checks an Authorization header against CONSOLE_PASSWORD. The user name does not matter. */
export function isStaff(authorization: string | null): boolean {
  const password = process.env.CONSOLE_PASSWORD;
  // Without a password only local development is open.
  if (!password) return process.env.NODE_ENV === "development";
  if (!authorization?.startsWith("Basic ")) return false;
  const credentials = decode(authorization);
  const given = credentials.slice(credentials.indexOf(":") + 1);
  return timingSafeEqual(digest(given), digest(password));
}

/** The name typed at sign-in. Everyone shares one password, so this is a label and not proof of identity. */
export function staffName(authorization: string | null): string {
  return (authorization?.startsWith("Basic ") ? decode(authorization).split(":")[0].trim().slice(0, 80) : "") || "staff";
}

const TRIES = 20, WINDOW = 10 * 60_000;
const misses = new Map<string, { count: number; until: number }>();

/** True once an address has sent too many wrong passwords. Kept in memory, so each server instance counts for itself. */
export function isLockedOut(ip: string, now = Date.now()): boolean {
  const entry = misses.get(ip);
  if (entry && entry.until <= now) misses.delete(ip);
  return (misses.get(ip)?.count ?? 0) >= TRIES;
}
export function countWrongPassword(ip: string, now = Date.now()): void {
  if (misses.size > 10_000) misses.clear(); // memory stays small under attack
  const entry = misses.get(ip);
  if (entry && entry.until > now) entry.count++;
  else misses.set(ip, { count: 1, until: now + WINDOW });
}
