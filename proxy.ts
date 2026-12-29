import { NextResponse, type NextRequest } from "next/server";
import { hasAdminAccount } from "@/lib/admin/is-admin";
import { supabaseConfig } from "@/lib/config";
import { contentSecurityPolicy } from "@/lib/csp";
import { firstPart, isPage } from "@/lib/pages";
import { askedOrigin, betterOrigin, pickOrigin } from "@/lib/site-origin";
import { isSessionCookie, newClient } from "@/lib/supabase/client";

/**
 * Runs before every page: sets the Content-Security-Policy and renews the session
 * when it is about to expire. Who may see something is decided by the pages and actions
 * themselves. One thing comes on top of that: for everybody but the admin, an admin address
 * is handled as what it is for them, an address that no page has.
 */
export async function proxy(request: NextRequest) {
  const config = supabaseConfig();
  const { pathname, search, searchParams } = request.nextUrl;
  const asked = askedOrigin(request.headers);

  // Only visits: a page that is already open at the other address can still save.
  const better = betterOrigin(asked, process.env);
  if (better && ["GET", "HEAD"].includes(request.method)) {
    return NextResponse.redirect(`${better}${pathname}${search}`, 307);
  }

  // When Supabase does not know our callback address it sends people to the home page
  // instead, with the login code still attached. Pass it on, so the link works anyway.
  if (
    pathname === "/" &&
    ["code", "token_hash", "error_code", "message"].some((key) => searchParams.has(key))
  ) {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/callback";
    return NextResponse.redirect(url, 303);
  }

  const https = pickOrigin(asked, process.env).startsWith("https:");

  const csp = contentSecurityPolicy({
    nonce: Buffer.from(crypto.randomUUID()).toString("base64"),
    supabaseOrigin: config?.url,
    https,
    dev: process.env.NODE_ENV === "development",
  });

  const renewed: Parameters<Parameters<typeof newClient>[2]["setAll"]>[0] = [];
  const cacheHeaders: Record<string, string> = {};
  let isAdmin = false;

  if (config && request.cookies.getAll().some(({ name }) => isSessionCookie(name))) {
    const supabase = newClient(config, https, {
      getAll: () => request.cookies.getAll(),
      setAll: (list, headers) => {
        for (const cookie of list) {
          request.cookies.set(cookie.name, cookie.value); // for the page rendered next
          renewed.push(cookie); // for the browser
        }
        Object.assign(cacheHeaders, headers);
      },
    });
    const { data } = await supabase.auth.getClaims();
    isAdmin = Boolean(data) && firstPart(pathname) === "admin" && (await hasAdminAccount(supabase));
  }

  const headers = new Headers(request.headers);
  headers.set("Content-Security-Policy", csp); // Next.js reads the nonce from here
  // An unknown address and an admin address go the same way, or the headers would differ.
  const response =
    !isPage(pathname) && !isAdmin
      ? NextResponse.rewrite(new URL("/not-here", request.url), { request: { headers } })
      : NextResponse.next({ request: { headers } });

  response.headers.set("Content-Security-Policy", csp);
  // Pages differ per visitor (header, theme), so no shared cache may keep them.
  response.headers.set("Cache-Control", "private, no-store");
  for (const [name, value] of Object.entries(cacheHeaders)) response.headers.set(name, value);
  for (const { name, value, options } of renewed) response.cookies.set(name, value, options);
  return response;
}

export const config = {
  // Not for pictures in posts: they are the same for everybody and browsers may keep them.
  matcher: ["/((?!_next/static|_next/image|icon.svg|favicon.ico|pictures/).*)"],
};
