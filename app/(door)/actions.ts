"use server";

import type { AuthError } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { getAdmin } from "@/lib/admin/account";
import { codePath } from "@/lib/admin/address";
import {
  isEmailLimit,
  isTooMany,
  isUnreachable,
  LINK_PROBLEMS,
  nameProblem,
  passwordProblem,
  SECOND_STEP,
  signInProblem,
  TOO_MANY,
  UNREACHABLE,
} from "@/lib/auth/errors";
import { clearFlow, mustWait, readFlow, writeFlow, type Flow } from "@/lib/auth/flow";
import type { FormState } from "@/lib/auth/form-state";
import {
  emailInput,
  nameInput,
  newPasswordInput,
  readForm,
  signInInput,
  signUpInput,
} from "@/lib/auth/inputs";
import { safeNext } from "@/lib/auth/safe-next";
import { afterSignIn, cameToResetPassword, getViewer, viewerOf } from "@/lib/auth/viewer";
import { siteSettings } from "@/lib/site-settings";
import { siteOrigin } from "@/lib/site-origin";
import { supabaseForRequest, type Client } from "@/lib/supabase/client";

/*
 * Every action is a POST, and Next.js refuses it when the Origin header is not our
 * own address. Together with SameSite=Lax cookies that stops other sites from
 * sending these forms for a visitor.
 */

const NOT_SET_UP: FormState = { message: "Sign-in is switched off right now. Try again later." };

const text = (form: FormData, name: string) => String(form.get(name) ?? "");
const callbackUrl = async () => `${await siteOrigin()}/auth/callback`;
const isHttps = async () => (await siteOrigin()).startsWith("https:");

/** For the server log: codes only, never an address. */
const log = (what: string, error: { code?: string; status?: number }) =>
  console.error(`miniblogs: ${what} failed (${error.status ?? "?"} ${error.code ?? "no code"})`);

/** Sending an email takes time. A shared minimum hides whether one was really sent. */
async function atLeastOneSecond<T>(work: Promise<T>): Promise<T> {
  const [result] = await Promise.all([work, new Promise((resolve) => setTimeout(resolve, 1000))]);
  return result;
}

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const input = readForm(signInInput, form);
  const values = { email: text(form, "email") };
  if (!input.ok) return { errors: input.errors, values };
  const supabase = await supabaseForRequest();
  if (!supabase) return { ...NOT_SET_UP, values };

  const next = safeNext(form.get("next"));
  const { error } = await supabase.auth.signInWithPassword(input.data);
  if (error) {
    switch (signInProblem(error)) {
      case "unconfirmed":
        await writeFlow({ kind: "signup", email: input.data.email, next, sentAt: 0 }, await isHttps());
        return { values, unconfirmed: true };
      case "too-many":
        return { values, message: TOO_MANY };
      case "unreachable":
        log("sign-in", error);
        return { values, message: UNREACHABLE };
      case "wrong":
        return { values, message: "The email or the password is wrong." };
    }
  }
  redirect(afterSignIn(await viewerOf(supabase), next));
}

export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  const input = readForm(signUpInput, form);
  const values = { email: text(form, "email") };
  if (!input.ok) return { errors: input.errors, values };
  const supabase = await supabaseForRequest({ keepProof: true });
  if (!supabase) return { ...NOT_SET_UP, values };

  const { email, password } = input.data;
  const next = safeNext(form.get("next"));
  if (mustWait(await readFlow(), email, Date.now())) redirect("/check-email");
  if (!(await siteSettings()).signUpsOpen) return { values, message: LINK_PROBLEMS.closed };

  const { data, error } = await atLeastOneSecond(
    supabase.auth.signUp({ email, password, options: { emailRedirectTo: await callbackUrl() } }),
  );
  if (error) {
    const passwordError = passwordProblem(error);
    if (passwordError) return { values, errors: { password: passwordError } };
    if (error.code === "email_address_invalid") {
      return { values, errors: { email: "We cannot send email to this address. Try another." } };
    }
    if (error.code === "signup_disabled") return { values, message: LINK_PROBLEMS.closed };
    if (isTooMany(error)) return { values, message: TOO_MANY };
    log("sign-up", error);
    // "Already has an account" and "too many emails" must look like every other sign-up.
    const secret = isEmailLimit(error) || (error.status ?? 500) < 500;
    if (!secret) return { values, message: UNREACHABLE };
  }
  // Only when "confirm email" is switched off in Supabase.
  if (data.session) redirect(afterSignIn(await viewerOf(supabase), next));

  await writeFlow({ kind: "signup", email, next, sentAt: Date.now() }, await isHttps());
  redirect("/check-email");
}

/** Sends the reset email or the confirmation email. Returns a message only for problems that reveal nothing. */
async function sendLink(supabase: Client, kind: Flow["kind"], email: string): Promise<string | null> {
  const to = await callbackUrl();
  const { error } = await atLeastOneSecond<{ error: AuthError | null }>(
    kind === "reset"
      ? supabase.auth.resetPasswordForEmail(email, { redirectTo: to })
      : supabase.auth.resend({ type: "signup", email, options: { emailRedirectTo: to } }),
  );
  if (!error) return null;
  if (isTooMany(error)) return TOO_MANY;
  log("sending a link", error);
  return isUnreachable(error) ? UNREACHABLE : null;
}

export async function forgotPassword(_: FormState, form: FormData): Promise<FormState> {
  const input = readForm(emailInput, form);
  const values = { email: text(form, "email") };
  if (!input.ok) return { errors: input.errors, values };
  const supabase = await supabaseForRequest({ keepProof: true });
  if (!supabase) return { ...NOT_SET_UP, values };

  const { email } = input.data;
  const flow = await readFlow();
  if (!(flow?.kind === "reset" && mustWait(flow, email, Date.now()))) {
    const problem = await sendLink(supabase, "reset", email);
    if (problem) return { values, message: problem };
    await writeFlow({ kind: "reset", email, next: "/", sentAt: Date.now() }, await isHttps());
  }
  redirect("/check-email");
}

export async function sendAgain(): Promise<FormState> {
  const flow = await readFlow();
  if (!flow?.email) redirect("/login");
  if (mustWait(flow, flow.email, Date.now())) {
    return { message: "We sent one less than a minute ago. Wait a moment, then try again." };
  }
  const supabase = await supabaseForRequest({ keepProof: true });
  if (!supabase) return NOT_SET_UP;
  const problem = await sendLink(supabase, flow.kind, flow.email);
  if (problem) return { message: problem };
  await writeFlow({ ...flow, sentAt: Date.now() }, await isHttps());
  return { done: "Done. Use the newest email, the older links stop working." };
}

export async function setNewPassword(_: FormState, form: FormData): Promise<FormState> {
  const input = readForm(newPasswordInput, form);
  if (!input.ok) return { errors: input.errors };
  const supabase = await supabaseForRequest();
  if (!supabase) return NOT_SET_UP;
  const viewer = await viewerOf(supabase);
  if (!viewer || !cameToResetPassword(viewer)) redirect("/forgot?problem=expired");

  // Supabase also signs out this account everywhere else.
  const { error } = await supabase.auth.updateUser({ password: input.data.password });
  if (error) {
    const passwordError = passwordProblem(error);
    if (passwordError) return { errors: { password: passwordError } };
    if (isTooMany(error)) return { message: TOO_MANY };
    if (error.code === "insufficient_aal") {
      if (await getAdmin()) redirect(codePath("/new-password"));
      return { message: SECOND_STEP };
    }
    log("new password", error);
    return { message: isUnreachable(error) ? UNREACHABLE : "That did not work. Ask for a new link." };
  }
  await clearFlow();
  redirect("/?news=password");
}

export async function continueWithGoogle(form: FormData) {
  const supabase = await supabaseForRequest();
  if (!supabase) redirect("/login");
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: await callbackUrl(), skipBrowserRedirect: true },
  });
  if (error || !data.url) redirect("/login?problem=google");
  await writeFlow({ kind: "google", next: safeNext(form.get("next")), sentAt: 0 }, await isHttps());
  redirect(data.url);
}

export async function chooseName(_: FormState, form: FormData): Promise<FormState> {
  const values = { username: text(form, "username"), displayName: text(form, "displayName") };
  const input = readForm(nameInput, form);
  if (!input.ok) return { errors: input.errors, values };
  const supabase = await supabaseForRequest();
  const viewer = await getViewer();
  if (!supabase || !viewer) redirect("/login?next=/choose-name");
  if (viewer.pausedReason)
    return { values, message: "Your account is paused, so you cannot change your name now." };

  const { username, displayName } = input.data;
  const { data, error } = await supabase
    .from("profiles")
    .update({ username, display_name: displayName })
    .eq("id", viewer.id)
    .select("id");
  const wrong = error && nameProblem(error, username);
  if (wrong) return { values, ...wrong };
  if (error || data.length === 0) {
    log("saving a name", error ?? { code: "no row" });
    return { values, message: "We could not save your name. Try again in a minute." };
  }
  redirect(safeNext(form.get("next")));
}

/** "Not now": remember it, so we do not ask at every sign-in. The name can still be chosen from "Your page". */
export async function skipName(form: FormData) {
  const supabase = await supabaseForRequest();
  if (supabase) {
    const { error } = await supabase.auth.updateUser({ data: { name_asked: true } });
    if (error) log("skipping the name", error);
  }
  redirect(safeNext(form.get("next")));
}
