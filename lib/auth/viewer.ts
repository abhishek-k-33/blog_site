import "server-only";
import { cache } from "react";
import { z } from "zod";
import { supabaseForRequest, type Client } from "../supabase/client";
import { isRandomUsername } from "./inputs";

const claimsSchema = z.object({
  sub: z.uuid(),
  aal: z.enum(["aal1", "aal2"]).catch("aal1"),
  amr: z.array(z.object({ method: z.string(), timestamp: z.number() })).catch([]),
  user_metadata: z.object({ name_asked: z.literal(true).optional().catch(undefined) }).catch({}),
});

const profileSchema = z.object({
  username: z.string(),
  display_name: z.string(),
  account_pauses: z.object({ reason: z.string() }).nullable(),
});

export type Viewer = {
  id: string;
  /** "aal2" after two-step login. The admin tab (M8) needs it; the database checks it too. */
  aal: "aal1" | "aal2";
  /** How and when this session signed in, for example { method: "recovery" }. */
  amr: { method: string; timestamp: number }[];
  /** null when the profile could not be loaded. Signing in still works then. */
  profile: { username: string; displayName: string; needsName: boolean } | null;
  pausedReason: string | null;
  /** The "choose your name" page was answered with "Not now". A hint, never a permission. */
  nameAsked: boolean;
};

async function loadProfile(supabase: Client, id: string) {
  const { data, error } = await supabase
    .from("profiles")
    .select("username, display_name, account_pauses(reason)")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`profile: ${error.code}`);
  return data ? profileSchema.parse(data) : null;
}

/** Who a client is signed in as. The token is verified by getClaims, never just read. */
export async function viewerOf(supabase: Client): Promise<Viewer | null> {
  const { data } = await supabase.auth.getClaims();
  const claims = claimsSchema.safeParse(data?.claims).data;
  if (!claims) return null;

  let row: z.output<typeof profileSchema> | null = null;
  try {
    row = await loadProfile(supabase, claims.sub);
    if (!row) {
      // The sign-up trigger never blocks a sign-up, so a profile can be missing.
      const { error } = await supabase.rpc("ensure_my_profile");
      if (error) throw new Error(`ensure_my_profile: ${error.code}`);
      row = await loadProfile(supabase, claims.sub);
    }
  } catch (error) {
    console.error("miniblogs: could not load the profile.", error instanceof Error ? error.message : "");
  }

  return {
    id: claims.sub,
    aal: claims.aal,
    amr: claims.amr,
    profile: row && {
      username: row.username,
      displayName: row.display_name,
      needsName: isRandomUsername(row.username),
    },
    pausedReason: row?.account_pauses?.reason ?? null,
    nameAsked: claims.user_metadata.name_asked === true,
  };
}

/** The signed-in person, or null. Asked once per request, however many parts need it. */
export const getViewer = cache(async () => {
  const supabase = await supabaseForRequest();
  return supabase ? viewerOf(supabase) : null;
});

/** Came here through a "forgot password" link in the last hour. */
export const cameToResetPassword = (viewer: Viewer, now = Date.now()) =>
  viewer.amr.some(
    ({ method, timestamp }) =>
      (method === "recovery" || method === "otp") && now / 1000 - timestamp < 60 * 60,
  );

/** The page after signing in: once to "choose your name", otherwise where they wanted to go. */
export const afterSignIn = (viewer: Viewer | null, next: string) =>
  viewer?.profile?.needsName && !viewer.nameAsked && !viewer.pausedReason
    ? `/choose-name?next=${encodeURIComponent(next)}`
    : next;

/** Is the "new sign-ups" switch off? Unknown counts as open: the database decides anyway. */
export async function signUpsClosed(supabase: Client): Promise<boolean> {
  const { data } = await supabase.from("site_settings").select("signups_open").maybeSingle();
  return data?.signups_open === false;
}

/** The server's time for this request, the same everywhere on the page. */
export const requestTime = cache(() => Date.now());
