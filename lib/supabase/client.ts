import "server-only";
import { createServerClient, type SetAllCookies } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import type { SupabaseConfig } from "../config";
import { supabaseConfig } from "../config";
import { siteOrigin } from "../site-origin";

const SESSION_COOKIE = "session";

/**
 * The one way to make a Supabase client. Always call it inside a request and never
 * keep the result in a module variable: a client belongs to one visitor.
 * Cookies are httpOnly, which is possible because the browser has no Supabase client.
 */
export function newClient(
  config: SupabaseConfig,
  secure: boolean,
  cookieMethods: {
    getAll: () => { name: string; value: string }[];
    setAll: SetAllCookies;
  },
) {
  return createServerClient(config.url, config.publicKey, {
    db: { schema: "blog" },
    global: { fetch: fetchOnce },
    cookieOptions: { name: SESSION_COOKIE, httpOnly: true, secure, sameSite: "lax", path: "/" },
    cookies: cookieMethods,
  });
}

/**
 * Every read is a new one, and gives up after ten seconds. Without a signal, Next.js
 * answers a repeated request on the same page from memory, so a profile that was just
 * made would still look missing.
 */
const fetchOnce: typeof fetch = (input, init) =>
  fetch(input, { ...init, cache: "no-store", signal: init?.signal ?? AbortSignal.timeout(10_000) });

export const isSessionCookie = (name: string) =>
  name.startsWith(SESSION_COOKIE) && !name.includes("code-verifier");

type Options = {
  /**
   * Leave the login proof cookies alone when a request fails. Otherwise a stranger
   * could see from their own cookies that "too many emails" came back, and with it
   * that the address has an account.
   */
  keepProof?: boolean;
};

/** The client for the current page, action or route; null when the site has no settings. */
export async function supabaseForRequest({ keepProof = false }: Options = {}) {
  const jar = await cookies();
  const config = supabaseConfig();
  if (!config) return null;
  const secure = (await siteOrigin()).startsWith("https:");
  return newClient(config, secure, {
    getAll: () => jar.getAll(),
    setAll: (list) => {
      try {
        for (const { name, value, options } of list) {
          if (keepProof && value === "" && name.includes("code-verifier")) continue;
          jar.set(name, value, options);
        }
      } catch {
        // Pages cannot set cookies. proxy.ts has already renewed the session for them.
      }
    },
  });
}
export type Client = NonNullable<Awaited<ReturnType<typeof supabaseForRequest>>>;

/**
 * A visitor who is never signed in: no cookies go in or out. For things everybody gets to
 * see the same way, such as the pictures in link previews.
 */
export function anonymousClient() {
  const config = supabaseConfig();
  if (!config) return null;
  return createClient(config.url, config.publicKey, {
    db: { schema: "blog" },
    global: { fetch: fetchOnce },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
