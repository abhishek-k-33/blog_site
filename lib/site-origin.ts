import "server-only";
import { headers } from "next/headers";

type Env = Record<string, string | undefined>;

/** Addresses this deployment is known by. The first one is the main address. */
export function knownOrigins(env: Env): string[] {
  const vercel = [env.VERCEL_PROJECT_PRODUCTION_URL, env.VERCEL_BRANCH_URL, env.VERCEL_URL];
  // A preview must link back to itself, not to the live site.
  if (env.VERCEL_ENV !== "production") vercel.push(vercel.shift());
  const site = env.SITE_URL && URL.canParse(env.SITE_URL) ? [new URL(env.SITE_URL).origin] : [];
  return [...site, ...vercel.filter(Boolean).map((host) => `https://${host}`)];
}

/**
 * The address to put in emails and login redirects. The Host header comes from the
 * visitor, so it is used only when it is one of ours: otherwise someone could make
 * us email a link to their own site. (Supabase's list of allowed redirect URLs is
 * the second guard.) With no known address at all, as in local development, the
 * header is all there is.
 */
export function pickOrigin(host: string, proto: string, env: Env): string {
  const asked = `${proto}://${host}`;
  const known = knownOrigins(env);
  return known.length === 0 || known.includes(asked) ? asked : known[0];
}

export async function siteOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto")?.split(",")[0] ?? "http";
  return pickOrigin(host, proto, process.env);
}
