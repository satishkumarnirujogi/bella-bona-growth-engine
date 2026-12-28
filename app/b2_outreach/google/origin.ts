import "server-only";
import { headers } from "next/headers";

/** The address people open the app at. Google only sends them back to an address that is registered there. */
export async function siteOrigin(): Promise<string> {
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
}
