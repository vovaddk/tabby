import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = "tabby_session";
const SESSION_MAX_AGE_S = 30 * 24 * 60 * 60;
const PROTECTED = ["/dashboard", "/groups"];

/**
 * Optimistic checks only: real authentication happens against the sessions
 * table in every page and server action. This redirects signed-out visitors
 * early and slides the cookie expiry forward on page loads.
 */
export function proxy(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const { pathname } = request.nextUrl;

  if (!token && PROTECTED.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    const url = new URL("/sign-in", request.url);
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  const response = NextResponse.next();
  if (token && request.method === "GET") {
    response.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: SESSION_MAX_AGE_S,
    });
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\.(?:png|svg|ico)$).*)"],
};
