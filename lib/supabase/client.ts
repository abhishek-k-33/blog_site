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
export const fetchOnce: typeof fetch = (input, init) =>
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

/**
 * Like supabaseForRequest, but a new session waits until accept() is called. Until then
 * the browser keeps the session it had.
 *
 * acceptRenewal() is for after updateUser(): that stores the session once more only when it
 * worked, so a new session cookie would tell the outcome. It leaves that last one out, and
 * still keeps a login that was renewed on the way: its old refresh token is used up.
 */
export async function supabaseOnHold({ keepProof = false }: Options = {}) {
  const jar = await cookies();
  const config = supabaseConfig();
  if (!config) return null;
  const waiting: Parameters<SetAllCookies>[0][] = [];
  const supabase = newClient(config, (await siteOrigin()).startsWith("https:"), {
    getAll: () => jar.getAll(),
    setAll: (list) => {
      const session = list.filter(({ name }) => isSessionCookie(name));
      if (session.length > 0) waiting.push(session);
      for (const { name, value, options } of list) {
        if (isSessionCookie(name) || (keepProof && value === "")) continue;
        jar.set(name, value, options);
      }
    },
  });
  const write = (lists: typeof waiting) =>
    lists.flat().forEach(({ name, value, options }) => jar.set(name, value, options));
  const accept = () => write(waiting);
  const acceptRenewal = (updated: boolean) => write(updated ? waiting.slice(0, -1) : waiting);
  return { supabase, accept, acceptRenewal };
}

/** Takes the session out of this browser, whatever Supabase says. */
export async function forgetSession() {
  const jar = await cookies();
  for (const { name } of jar.getAll()) if (isSessionCookie(name)) jar.delete(name);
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
