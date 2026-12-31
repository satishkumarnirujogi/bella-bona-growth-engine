import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { CALLBACK, googleAccount, signInUrl } from "@/builds/b2_outreach/google";
import { requireStaff } from "@/shared/require-staff";
import { siteOrigin } from "../origin";

/** Sends the person to Google. The cookie proves on the way back that this browser started it. */
export async function GET() {
  await requireStaff("outreach.google.connect");
  if (!(await googleAccount()).ready) redirect("/b2_outreach?google=client#connections");
  const state = randomBytes(24).toString("base64url");
  const origin = await siteOrigin();
  (await cookies()).set("google_state", state, { httpOnly: true, sameSite: "lax", secure: origin.startsWith("https"), path: CALLBACK, maxAge: 600 });
  redirect(await signInUrl(origin, state));
}
