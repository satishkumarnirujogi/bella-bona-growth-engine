import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { CALLBACK, finishSignIn, SignInError, type Problem } from "@/builds/b2_outreach/google";
import { requireStaff } from "@/shared/require-staff";
import { siteOrigin } from "../origin";

/** Google sends the person back here. */
export async function GET(request: NextRequest) {
  await requireStaff("outreach.google.callback");
  const jar = await cookies();
  const expected = jar.get("google_state")?.value;
  jar.delete({ name: "google_state", path: CALLBACK });
  const query = request.nextUrl.searchParams;
  let problem: Problem | null = null;
  if (!expected || query.get("state") !== expected) problem = "expired";
  else if (!query.get("code")) problem = "denied";
  else {
    try { await finishSignIn(await siteOrigin(), query.get("code")!); } catch (error) {
      console.error("Google sign-in failed", error);
      problem = error instanceof SignInError ? error.problem : "failed";
    }
  }
  redirect(`/b2_outreach${problem ? `?google=${problem}` : ""}#connections`);
}
