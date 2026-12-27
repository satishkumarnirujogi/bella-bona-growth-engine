import type { NextRequest } from "next/server";
import { isStaff } from "@/shared/staff";

/** proxy.ts leaves /b4_inbound open to the public, so the inbox asks for the console password here. */
export function GET(request: NextRequest) {
  if (isStaff(request.headers.get("authorization"))) {
    return new Response(null, { status: 303, headers: { Location: "/b4_inbound/inbox" } });
  }
  return new Response("Sign in to continue.", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Growth engine", charset="UTF-8"' },
  });
}
