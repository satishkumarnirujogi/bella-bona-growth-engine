import { createHash, timingSafeEqual } from "node:crypto";

const digest = (text: string) => createHash("sha256").update(text).digest();

/** Checks an Authorization header against CONSOLE_PASSWORD. The user name does not matter. */
export function isStaff(authorization: string | null): boolean {
  const password = process.env.CONSOLE_PASSWORD;
  // Without a password only local development is open.
  if (!password) return process.env.NODE_ENV === "development";
  if (!authorization?.startsWith("Basic ")) return false;
  const credentials = Buffer.from(authorization.slice(6), "base64").toString("utf8");
  const given = credentials.slice(credentials.indexOf(":") + 1);
  return timingSafeEqual(digest(given), digest(password));
}
