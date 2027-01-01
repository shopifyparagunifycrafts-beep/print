import { NextResponse, type NextRequest } from "next/server";
import { COOKIE, MIN_PASSWORD, sessionToken } from "@/lib/auth";

const forbidden = (why = "Forbidden") => new NextResponse(why, { status: 403 });

/**
 * Without APP_PASSWORD only this PC may use the app. With it (the hosted app) every page and API needs sign-in.
 * Other websites may never post to it.
 */
export async function proxy(request: NextRequest) {
  const host = request.headers.get("host") ?? "";
  const origin = request.headers.get("origin");
  if (request.method !== "GET" && origin && new URL(origin).host !== host) return forbidden();
  const password = process.env.APP_PASSWORD;
  if (!password)
    return /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) ? NextResponse.next() : forbidden("Set APP_PASSWORD to use this app online");
  if (password.length < MIN_PASSWORD) return forbidden(`APP_PASSWORD must be at least ${MIN_PASSWORD} characters`);
  const { pathname } = request.nextUrl;
  if (pathname === "/login" || pathname === "/api/login") return NextResponse.next();
  if (request.cookies.get(COOKIE)?.value === (await sessionToken(password))) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Sign in again" }, { status: 401 });
  return NextResponse.redirect(new URL("/login", request.url));
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
