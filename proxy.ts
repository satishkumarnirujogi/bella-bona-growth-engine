import { NextResponse, type NextRequest } from "next/server";
import { countWrongPassword, isLockedOut, isStaff } from "./shared/staff";

// Everything needs the password except the lead magnet, because leads contain personal data.
export function proxy(request: NextRequest) {
  // Browsers send the password by themselves, so changes asked for by other websites are refused.
  const site = request.headers.get("sec-fetch-site");
  if (!["GET", "HEAD"].includes(request.method) && site && site !== "same-origin" && site !== "none") {
    return new NextResponse("Forbidden", { status: 403 });
  }
  const authorization = request.headers.get("authorization");
  const ip = request.headers.get("x-real-ip") ?? "local"; // Vercel sets this header itself
  if (authorization) {
    if (isLockedOut(ip)) return new NextResponse("Too many wrong passwords. Try again in 10 minutes.", { status: 429, headers: { "Retry-After": "600" } });
    if (!isStaff(authorization)) countWrongPassword(ip);
  }
  const path = request.nextUrl.pathname;
  const isPublic = path === "/b4_inbound" || path.startsWith("/b4_inbound/");
  if (isPublic || isStaff(authorization)) return NextResponse.next();
  return new NextResponse("Sign in to continue.", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Growth engine", charset="UTF-8"' },
  });
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
