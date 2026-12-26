import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { callbackProblem, isUnreachable, type LinkProblem } from "@/lib/auth/errors";
import { clearFlow, readFlow } from "@/lib/auth/flow";
import { afterSignIn, signUpsClosed, viewerOf } from "@/lib/auth/viewer";
import { supabaseForRequest } from "@/lib/supabase/client";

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
    // Already signed in, for example after using the same link twice.
    const to = (await viewerOf(supabase)) ? "/" : flow?.kind === "reset" ? "/forgot" : "/login";
    // "#top" replaces the error details that Supabase puts after the # in the address.
    redirect(`${to}?problem=${problem}#top`);
  };

  const code = query.get("code");
  const tokenHash = query.get("token_hash");
  const type = EMAIL_LINKS.find((known) => known === query.get("type"));
  let recovery = false;

  if (query.has("error") || query.has("error_code")) {
    // The database refuses new accounts while sign-ups are closed; Google sign-in learns it here.
    if (query.get("error") === "server_error" && (await signUpsClosed(supabase))) await fail("closed");
    await fail(callbackProblem(query.get("error_code"), query.get("error"), flow?.kind === "google"));
  } else if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error?.name === "AuthPKCECodeVerifierMissingError" || error?.code === "bad_code_verifier") {
      await fail("other-browser");
    }
    if (error) await fail(isUnreachable(error) ? "unavailable" : "expired");
    recovery = (data as { redirectType?: string | null }).redirectType === "recovery";
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (error) await fail(isUnreachable(error) ? "unavailable" : "expired");
    recovery = type === "recovery";
  } else {
    await fail("expired");
  }

  await clearFlow();
  redirect(recovery ? "/new-password" : afterSignIn(await viewerOf(supabase), flow?.next ?? "/"));
}
