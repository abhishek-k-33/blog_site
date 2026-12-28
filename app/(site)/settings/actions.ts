"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { justUsedGoogle } from "@/lib/account/proof";
import { removeAccount, removePictures } from "@/lib/account/remove";
import { checkPassword, readAccount, readSummary, type Account } from "@/lib/account/server";
import { LOST_PASSWORD, whatGoes, whatStays } from "@/lib/account/words";
import { getAdmin } from "@/lib/admin/account";
import {
  isEmailLimit,
  isTooMany,
  isUnreachable,
  nameProblem,
  passwordProblem,
  SECOND_STEP,
  TOO_MANY,
  UNREACHABLE,
} from "@/lib/auth/errors";
import { clearFlow, mustWaitToChange, readFlow, writeFlow } from "@/lib/auth/flow";
import type { FormState } from "@/lib/auth/form-state";
import { changeEmailInput, changePasswordInput, profileInput, readForm } from "@/lib/auth/inputs";
import { getViewer, type Viewer } from "@/lib/auth/viewer";
import { FAILED, OTHER_PERSON, PAUSED, SIGNED_OUT } from "@/lib/reactions/words";
import { siteOrigin } from "@/lib/site-origin";
import { forgetSession, supabaseForRequest, supabaseOnHold, type Client } from "@/lib/supabase/client";
import { accountTools } from "@/lib/supabase/secret";

/*
 * Everything on the settings page. `user` is the account the page was opened with. It is
 * only compared: whose account changes is always decided by the verified session.
 */

const text = (form: FormData, name: string) => String(form.get(name) ?? "");
const isHttps = async () => (await siteOrigin()).startsWith("https:");
const callbackUrl = async () => `${await siteOrigin()}/auth/callback`;

/** Codes only, never an address or a name. */
const log = (what: string, error: { code?: string; status?: number; message?: string }) =>
  console.error(`miniblogs: ${what} failed (${error.status ?? "?"} ${error.code || "no code"})`);

type Asking = { supabase: Client; viewer: Viewer };

/** `signedOut`: this browser has no login any more, so only signing in helps. */
async function whoAsks(user: unknown): Promise<Asking | { message: string; signedOut?: true }> {
  const supabase = await supabaseForRequest();
  const viewer = await getViewer();
  if (!supabase || !viewer) return { message: SIGNED_OUT, signedOut: true };
  return viewer.id === user ? { supabase, viewer } : { message: OTHER_PERSON };
}

// ---- profile and privacy -----------------------------------------------------

export async function saveProfile(_: FormState, form: FormData): Promise<FormState> {
  const values = {
    username: text(form, "username"),
    displayName: text(form, "displayName"),
    bio: text(form, "bio"),
  };
  const asking = await whoAsks(form.get("user"));
  if ("message" in asking) return { values, message: asking.message };
  if (asking.viewer.pausedReason) return { values, message: PAUSED };
  const input = readForm(profileInput, form);
  if (!input.ok) return { values, errors: input.errors };

  const { username, displayName, bio } = input.data;
  const { error } = await asking.supabase.rpc("save_profile", {
    p_username: username,
    p_display_name: displayName,
    p_bio: bio,
  });
  if (error) {
    const wrong = nameProblem(error, username);
    if (wrong) return { values, ...wrong };
    log("saving a profile", error);
    // Without a code from the database it can have worked, and only the answer was lost.
    return { values, message: error.code ? `${FAILED} Nothing was changed.` : NOT_KNOWN };
  }
  refresh();
  const moved = username !== asking.viewer.profile?.username;
  return {
    values: input.data,
    done: moved ? `Saved. Your page is now at /profile/${username}.` : "Saved.",
  };
}

export type PrivacyAnswer = { isPrivate: boolean | null; done?: string; problem?: string };

const NOT_KNOWN = "We got no answer, so we do not know if this was saved. Load this page again to see.";

/** What is saved now, or null when even that cannot be read. */
async function savedPrivacy({ supabase, viewer }: Asking): Promise<boolean | null> {
  const { data } = await supabase.from("profiles").select("is_private").eq("id", viewer.id).maybeSingle();
  return data ? data.is_private === true : null;
}

/** For after an answer that got lost on the way: the browser cannot know what happened. */
export async function readPrivacy(user: unknown): Promise<PrivacyAnswer> {
  const asking = await whoAsks(user);
  if ("message" in asking) return { isPrivate: null, problem: asking.message };
  const isPrivate = await savedPrivacy(asking);
  if (isPrivate === null) return { isPrivate, problem: NOT_KNOWN };
  const now = isPrivate ? "private" : "public";
  return { isPrivate, problem: `We got no answer, so we looked again: your profile is ${now}.` };
}

/** The tick box. Always answers with what is really saved, as far as that can be found out. */
export async function savePrivacy(user: unknown, wanted: unknown): Promise<PrivacyAnswer> {
  const asking = await whoAsks(user);
  if ("message" in asking) return { isPrivate: null, problem: asking.message };
  if (asking.viewer.pausedReason) return { isPrivate: await savedPrivacy(asking), problem: PAUSED };
  if (typeof wanted !== "boolean") return { isPrivate: await savedPrivacy(asking), problem: FAILED };
  const { data, error } = await asking.supabase
    .from("profiles")
    .update({ is_private: wanted })
    .eq("id", asking.viewer.id)
    .select("id");
  if (error || data.length === 0) {
    log("saving the privacy switch", error ?? { code: "no row" });
    // It can have worked all the same, when only the answer of the database was too late.
    const isPrivate = await savedPrivacy(asking);
    if (isPrivate === null) return { isPrivate, problem: NOT_KNOWN };
    if (isPrivate !== wanted) return { isPrivate, problem: `${FAILED} Nothing was changed.` };
  }
  refresh();
  return {
    isPrivate: wanted,
    done: wanted ? "Your profile is private now." : "Everyone can see your profile now.",
  };
}

// ---- email and password ------------------------------------------------------

/** The account of the asker, once the current password is right. Else what to say, for this field. */
async function provedByPassword(
  { supabase }: Asking,
  password: string,
  field: string,
): Promise<{ account: Account } | { refused: FormState }> {
  let account: Account | "gone";
  try {
    account = await readAccount(supabase);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "");
    return { refused: { message: UNREACHABLE } };
  }
  if (account === "gone") return { refused: { message: SIGNED_OUT } };
  if (!account.hasPassword) {
    return { refused: { message: "You sign in with Google, so there is no password to check here." } };
  }
  switch (await checkPassword(account, password)) {
    case "right":
      return { account };
    case "wrong":
      return { refused: { errors: { [field]: "This is not your current password." } } };
    case "too-many":
      return { refused: { message: TOO_MANY } };
    case "unreachable":
      return { refused: { message: UNREACHABLE } };
  }
}

/** Answers that both changes can get from Supabase. Null: something else. */
async function changeProblem(error: {
  code?: string;
  status?: number;
  name?: string;
}): Promise<string | null> {
  if (error.code === "insufficient_aal") {
    return (await getAdmin())
      ? "This account uses two-step login. Sign in with the code from your phone first, then try again."
      : SECOND_STEP;
  }
  if (error.code === "reauthentication_needed") {
    return "You signed in a while ago. Sign out, sign in again, then change it.";
  }
  if (isTooMany(error)) return TOO_MANY;
  return isUnreachable(error) ? UNREACHABLE : null;
}

export async function changeEmail(_: FormState, form: FormData): Promise<FormState> {
  const values = { newEmail: text(form, "newEmail") };
  const asking = await whoAsks(form.get("user"));
  if ("message" in asking) return { values, message: asking.message };
  const input = readForm(changeEmailInput, form);
  if (!input.ok) return { values, errors: input.errors };
  const proof = await provedByPassword(asking, input.data.emailPassword, "emailPassword");
  if ("refused" in proof) return { values, ...proof.refused };

  const { newEmail } = input.data;
  const old = proof.account.email;
  if (newEmail.toLowerCase() === old.toLowerCase()) {
    return { values, errors: { newEmail: "This is your address already." } };
  }
  if (mustWaitToChange(await readFlow(), Date.now())) {
    return { values, message: "You asked less than a minute ago. Wait a moment, then try again." };
  }

  // On hold, or the cookies would tell whether the address was free.
  const held = await supabaseOnHold({ keepProof: true });
  if (!held) return { values, message: FAILED };
  const [{ error }] = await Promise.all([
    held.supabase.auth.updateUser({ email: newEmail }, { emailRedirectTo: await callbackUrl() }),
    // Sending takes time. A shared minimum hides whether anything was sent, unless the mail
    // server is slower than this.
    sleep(1000),
  ]);
  held.acceptRenewal(!error);
  if (error) {
    if (error.code === "email_address_invalid") {
      return { values, errors: { newEmail: "We cannot send email to this address. Try another." } };
    }
    // An address that has an account, and "too many emails", which only comes for a free
    // address, must look like every other answer.
    const secret = error.code === "email_exists" || isEmailLimit(error);
    if (!secret) {
      const problem = await changeProblem(error);
      log("changing the email", error);
      return { values, message: problem ?? FAILED };
    }
  }
  await writeFlow({ kind: "email", next: "/settings", sentAt: Date.now() }, await isHttps());
  return {
    done: `If ${newEmail} can be used, links are on their way. Look in both mailboxes, ${old} and ${newEmail}, and open every link in this browser. Until that is done, your address stays ${old}. If nothing comes, look in your spam folder, or try another address.`,
  };
}

export async function changePassword(_: FormState, form: FormData): Promise<FormState> {
  const asking = await whoAsks(form.get("user"));
  if ("message" in asking) return asking;
  const input = readForm(changePasswordInput, form);
  if (!input.ok) return { errors: input.errors };
  const { currentPassword, newPassword } = input.data;
  const proof = await provedByPassword(asking, currentPassword, "currentPassword");
  if ("refused" in proof) return proof.refused;

  // Supabase also signs out this account everywhere else. It asks for the current password
  // only when that is switched on in the project, so it was checked above.
  const { error } = await asking.supabase.auth.updateUser({
    password: newPassword,
    current_password: currentPassword,
  });
  if (error) {
    const wrong = passwordProblem(error);
    if (wrong) return { errors: { newPassword: wrong } };
    log("changing the password", error);
    if (error.code === "current_password_mismatch") {
      return { errors: { currentPassword: "This is not your current password." } };
    }
    return { message: isUnreachable(error) ? LOST_PASSWORD : ((await changeProblem(error)) ?? FAILED) };
  }
  return { done: "Your new password is saved. You are signed out everywhere else." };
}

// ---- deleting the account ----------------------------------------------------

const UNAVAILABLE = "Deleting an account is not possible right now. Nothing was deleted.";
const ADMIN =
  "This is the account of the site's admin, so it cannot be deleted here. Without it, nobody could look after the site.";
const NOT_COUNTED =
  "We could not look up what would be deleted, so nothing was deleted. Try again in a minute.";

export type DeletionFacts = {
  goes: string[];
  stays: string[];
  /** What is needed first. "nothing": they came back from Google just now. */
  proof: "password" | "google" | "nothing";
  /** The Google account to use, when we know it. */
  google: string;
};

type Refused = { problem: string; signedOut?: true };
const refusedFor = ({ message, signedOut }: { message: string; signedOut?: true }): Refused => ({
  problem: message,
  signedOut,
});

/** Ways to say who you are. A password beats Google: only without one, Google is asked. */
const proofFor = (account: Account, viewer: Viewer): DeletionFacts["proof"] => {
  if (account.hasPassword || account.google === null) return "password";
  return justUsedGoogle(viewer.amr, Date.now()) ? "nothing" : "google";
};

/** What the box says, counted at the moment it opens. Deletes nothing. */
export async function askToDelete(user: unknown): Promise<DeletionFacts | Refused> {
  const asking = await whoAsks(user);
  if ("message" in asking) return refusedFor(asking);
  if (!accountTools()) return { problem: UNAVAILABLE };
  try {
    const [account, summary] = await Promise.all([
      readAccount(asking.supabase),
      readSummary(asking.supabase),
    ]);
    if (account === "gone") return { problem: SIGNED_OUT };
    if (summary.isOwner) return { problem: ADMIN };
    return {
      goes: whatGoes(summary),
      stays: whatStays(summary),
      proof: proofFor(account, asking.viewer),
      google: account.google ?? "",
    };
  } catch (error) {
    console.error(error instanceof Error ? error.message : "");
    return { problem: NOT_COUNTED };
  }
}

/** Starts a new Google sign-in, as proof. Coming back deletes nothing: the button must be pressed. */
export async function proveWithGoogle(user: unknown): Promise<{ url: string } | Refused> {
  const asking = await whoAsks(user);
  if ("message" in asking) return refusedFor(asking);
  const account = await readAccount(asking.supabase).catch(() => null);
  const { data, error } = await asking.supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: await callbackUrl(),
      skipBrowserRedirect: true,
      // Google shows which account is used. It has no documented way to ask for its password again.
      queryParams: {
        prompt: "select_account",
        ...(account && account !== "gone" && account.google ? { login_hint: account.google } : {}),
      },
    },
  });
  if (error || !data.url) return { problem: UNREACHABLE };
  // The id only tells the way back who should come. The proof is in the new session itself.
  await writeFlow({ kind: "delete", user: asking.viewer.id, next: "/settings", sentAt: 0 }, await isHttps());
  return { url: data.url };
}

const deletion = z.object({ user: z.string(), password: z.string().max(1000).optional() });
export type DeletionProblem = Refused & { wrongPassword?: boolean; needsGoogle?: boolean };

/** An upload that was on its way ends within ten seconds (lib/supabase/client.ts). */
const LATE = 15_000;

/** Deletes the account of whoever is signed in, after proof. Ends on the home page. */
export async function deleteAccount(input: unknown): Promise<DeletionProblem> {
  const { data } = deletion.safeParse(input);
  const asking = await whoAsks(data?.user);
  if ("message" in asking) return refusedFor(asking);
  const { viewer, supabase } = asking;
  const tools = accountTools();
  if (!tools) return { problem: UNAVAILABLE };

  let account: Account | "gone";
  try {
    account = await readAccount(supabase);
    if (account !== "gone" && (await readSummary(supabase)).isOwner) return { problem: ADMIN };
  } catch (error) {
    console.error(error instanceof Error ? error.message : "");
    return { problem: NOT_COUNTED };
  }
  const { id } = viewer;
  const note = (what: string) => console.error(`miniblogs: deleting account ${id}: ${what}`);
  if (account === "gone") {
    // Either deleted a moment ago from another tab, which is fine, or only signed out from
    // somewhere else. A token outlives that for a while, and it must not delete anything.
    const there = await tools.loginExists(id).catch((error) => {
      note(error instanceof Error ? error.message : "");
      return null;
    });
    if (there !== false) return { problem: there ? SIGNED_OUT : UNREACHABLE };
  } else {
    const proof = proofFor(account, viewer);
    if (proof === "google") {
      return { problem: "Sign in with Google again first. Nothing was deleted.", needsGoogle: true };
    }
    if (proof === "password") {
      if (!data?.password) return { problem: "Write your password.", wrongPassword: true };
      const answer = await checkPassword(account, data.password);
      if (answer === "wrong") {
        // An account that another tab deleted this very moment has no right password any more.
        const there = await tools.loginExists(id).catch(() => true);
        if (there) return { problem: "This is not your password.", wrongPassword: true };
      } else if (answer !== "right") {
        return { problem: answer === "too-many" ? TOO_MANY : UNREACHABLE };
      }
    }
  }

  const removed = await removeAccount(tools, id, note);
  switch (removed) {
    case "nothing":
      return { problem: "That did not work. Nothing was deleted. Try again in a minute." };
    case "partly":
      return {
        problem:
          "We could not finish. Your account and your texts are still here, but some of your pictures may be gone. Try again in a minute to delete the rest.",
      };
    case "unknown":
      return {
        problem:
          "We got no answer, so we do not know if your account is deleted. Load this page again: if you are still signed in, try once more.",
      };
    case "pictures-left":
      note("the account is gone but pictures are left. supabase/README.md says how to find them");
  }

  after(async () => {
    await sleep(LATE);
    await removePictures(tools, id).catch((error) =>
      note(`the last look for pictures failed. ${error instanceof Error ? error.message : ""}`),
    );
  });
  await forgetSession();
  await clearFlow();
  redirect(removed === "done" ? "/?news=account-deleted" : "/?news=account-deleted-pictures");
}
