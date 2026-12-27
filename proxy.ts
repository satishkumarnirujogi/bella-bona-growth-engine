import { NextResponse, type NextRequest } from "next/server";
import { isStaff } from "./shared/staff";

// Everything needs the password except the lead magnet, because leads contain personal data.
export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const isPublic = path === "/b4_inbound" || path.startsWith("/b4_inbound/");
  if (isPublic || isStaff(request.headers.get("authorization"))) return NextResponse.next();
  return new NextResponse("Sign in to continue.", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Growth engine", charset="UTF-8"' },
  });
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
