import "server-only";
import { headers } from "next/headers";

type Env = Record<string, string | undefined>;

/** SITE_URL, unless it is mistyped. "ttps://..." is an address too, but not one of a website. */
function mainOrigin(env: Env): string | null {
  const url = env.SITE_URL && URL.canParse(env.SITE_URL) ? new URL(env.SITE_URL) : null;
  return url && ["https:", "http:"].includes(url.protocol) ? url.origin : null;
}

/** Addresses this deployment is known by. The first one is the main address. */
export function knownOrigins(env: Env): string[] {
  const vercel = [env.VERCEL_PROJECT_PRODUCTION_URL, env.VERCEL_BRANCH_URL, env.VERCEL_URL];
  // A preview must link back to itself, not to the live site.
  if (env.VERCEL_ENV !== "production") vercel.push(vercel.shift());
  const site = mainOrigin(env);
  return [...(site ? [site] : []), ...vercel.filter(Boolean).map((host) => `https://${host}`)];
}

/**
 * The address to put in emails and login redirects. The Host header comes from the
 * visitor, so it is used only when it is one of ours: otherwise someone could make
 * us email a link to their own site. (Supabase's list of allowed redirect URLs is
 * the second guard.) With no known address at all, as in local development, the
 * header is all there is.
 */
export function pickOrigin(asked: string, env: Env): string {
  const known = knownOrigins(env);
  return known.length === 0 || known.includes(asked) ? asked : known[0];
}

/**
 * Where to send somebody who opened the live site at one of the other addresses that Vercel
 * gives it. Logins belong to one address, so a visitor would be signed out there. Null means
 * stay. Only addresses from Vercel are left: with a wrong SITE_URL the site must stay reachable.
 */
export function betterOrigin(asked: string, env: Env): string | null {
  const main = mainOrigin(env);
  if (!main || env.VERCEL_ENV !== "production" || asked === main) return null;
  return knownOrigins(env).includes(asked) ? main : null;
}

/** The address in the visitor's address bar, as the request says it. */
export function askedOrigin(headers: Headers): string {
  const host = headers.get("x-forwarded-host") ?? headers.get("host") ?? "localhost";
  const proto = headers.get("x-forwarded-proto")?.split(",")[0] ?? "http";
  return `${proto}://${host}`;
}

export const siteOrigin = async () => pickOrigin(askedOrigin(await headers()), process.env);
