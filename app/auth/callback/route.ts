import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { justUsedGoogle } from "@/lib/account/proof";
import { codePath } from "@/lib/admin/address";
import { hasAdminAccount } from "@/lib/admin/is-admin";
import { callbackProblem, isUnreachable, type LinkProblem } from "@/lib/auth/errors";
import { clearFlow, readFlow } from "@/lib/auth/flow";
import { afterSignIn, viewerOf } from "@/lib/auth/viewer";
import { siteSettings } from "@/lib/site-settings";
import { supabaseForRequest, supabaseOnHold } from "@/lib/supabase/client";

const EMAIL_LINKS = ["signup", "email", "recovery", "magiclink", "invite", "email_change"] as const;

/**
 * Where links from emails and Google bring people back. Handles both kinds of link:
 *  - ?code=...        the default Supabase emails, and Google
 *  - ?token_hash=...  if the email templates are ever changed to use it
 */
export async function GET(request: NextRequest) {
  // Only a visit may sign somebody in. Without this, a picture in a post could point here
  // with a stranger's login link and quietly switch every reader to the stranger's account.
  // A link inside a post could do the same after a click. Real ones come from an email or Google.
  const destination = request.headers.get("sec-fetch-dest");
  const fromOwnPage = request.headers.get("sec-fetch-site") === "same-origin";
  if (fromOwnPage || (destination && destination !== "document")) {
    return new Response("Not allowed", { status: 403 });
  }

  const query = request.nextUrl.searchParams;
  const supabase = await supabaseForRequest();
  if (!supabase) redirect("/login");
  const flow = await readFlow();

  const fail = async (problem: LinkProblem): Promise<never> => {
    if (flow?.kind === "phone") {
      const viewer = await viewerOf(supabase);
      // Only the admin has these pages. The note can be left over from before somebody else signed in.
      if (viewer && (await hasAdminAccount(supabase))) {
        const start = viewer.aal === "aal2" ? "/admin/phones?" : `${codePath("/admin/phones")}&`;
        redirect(`${start}problem=${problem}#top`);
      }
      // These two talk about deleting an account, which is not what this was about.
      if (problem === "google-delete" || problem === "other-google") problem = "google";
    }
    // Already signed in, for example after using the same link twice.
    const fromSettings = flow?.kind === "email" || flow?.kind === "delete";
    const to = (await viewerOf(supabase))
      ? fromSettings
        ? "/settings"
        : "/"
      : flow?.kind === "reset"
        ? "/forgot"
        : "/login";
    // "#top" replaces the error details that Supabase puts after the # in the address.
    redirect(`${to}?problem=${problem}#top`);
  };

  /**
   * A new email address can need two links, one from each mailbox. After the first one
   * Supabase signs nobody in and sends only a message. Its words are not repeated: anybody
   * can put words in an address.
   */
  const halfway = async (): Promise<never> =>
    redirect(`${(await viewerOf(supabase)) ? "/settings" : "/login"}?news=email-half#top`);

  /**
   * Supabase changes the address when the last link is opened, before it sends people here.
   * So a late or used code only means "no new login". Settings shows the address as it is now.
   */
  const changedAnyway = async () => {
    if (await viewerOf(supabase)) redirect("/settings?news=email#top");
  };

  /** A code works for five minutes after the email was asked for, but the link in it for longer. */
  const tooLate = (error: { code?: string }): LinkProblem => {
    if (error.code !== "flow_state_expired" || flow?.kind === "reset") return "expired";
    return flow?.kind === "google" ? "google" : "late";
  };

  const code = query.get("code");
  const tokenHash = query.get("token_hash");
  const type = EMAIL_LINKS.find((known) => known === query.get("type"));
  let recovery = false;
  // Signing in with Google as proof, before deleting an account or adding a phone. If somebody else comes
  // back, this browser must stay signed in as before, so the new session waits. The cookie
  // may be left over from a try that was given up, so any other link must work as always.
  const held = flow?.kind === "delete" || flow?.kind === "phone" ? await supabaseOnHold() : null;
  const { auth } = held?.supabase ?? supabase;
  let proof = false;

  if (query.has("error") || query.has("error_code")) {
    // The database refuses new accounts while sign-ups are closed; Google sign-in learns it here.
    if (query.get("error") === "server_error" && !(await siteSettings()).signUpsOpen) await fail("closed");
    if (held && query.get("error_code") !== "otp_expired") await fail("google-delete");
    await fail(callbackProblem(query.get("error_code"), query.get("error"), flow?.kind === "google"));
  } else if (code) {
    const { data, error } = await auth.exchangeCodeForSession(code);
    if (error && flow?.kind === "email" && !isUnreachable(error)) await changedAnyway();
    if (error?.name === "AuthPKCECodeVerifierMissingError" || error?.code === "bad_code_verifier") {
      await fail("other-browser");
    }
    if (error) await fail(isUnreachable(error) ? "unavailable" : held ? "google-delete" : tooLate(error));
    if (held) {
      const comesFrom = await viewerOf(held.supabase);
      proof = justUsedGoogle(comesFrom?.amr ?? [], Date.now());
      if (proof && data.user?.id !== flow?.user) {
        await auth.signOut({ scope: "local" });
        await fail("other-google");
      }
    }
    held?.accept();
    recovery = (data as { redirectType?: string | null }).redirectType === "recovery";
  } else if (tokenHash && type) {
    const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (error) await fail(isUnreachable(error) ? "unavailable" : "expired");
    if (type === "email_change" && !data.session) await halfway();
    recovery = type === "recovery";
  } else if (query.has("message")) {
    await halfway();
  } else {
    await fail("expired");
  }

  await clearFlow();
  const viewer = await viewerOf(supabase);
  if (proof && flow?.kind === "phone") redirect("/admin/phones");
  if (proof) redirect("/settings?confirm=delete#your-data");
  if (viewer?.amr.some(({ method }) => method === "email_change")) redirect("/settings?news=email#top");
  redirect(recovery ? "/new-password" : afterSignIn(viewer, flow?.next ?? "/"));
}
