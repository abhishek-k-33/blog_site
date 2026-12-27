import "server-only";
import type { AuthError } from "@supabase/supabase-js";
import { isTooMany, isUnreachable } from "../auth/errors";
import type { Client } from "../supabase/client";

/*
 * Two-step login: an app on the phone shows a new code every 30 seconds. The login server
 * keeps the phones and checks the codes. Once the account has a phone, the login server
 * itself lets nobody add or remove one without a code.
 *
 * The secret of a new phone goes from the login server straight into one answer to the
 * browser. It is never logged and never part of an address.
 */

export type Phone = { id: string; name: string; addedAt: string };

/** More than one, so that a lost phone is no problem. A few only: each one is a way in. */
export const MAX_PHONES = 3;

/** "gone": signed out somewhere else. */
export async function readPhones(
  supabase: Client,
): Promise<{ phones: Phone[]; unfinished: string[] } | "gone"> {
  const { data, error } = await supabase.auth.getUser();
  if (!data.user) {
    if (error && isUnreachable(error)) {
      throw new Error(`miniblogs: could not read the phones (${error.status} ${error.code ?? ""})`);
    }
    return "gone";
  }
  const all = (data.user.factors ?? []).filter(({ factor_type }) => factor_type === "totp");
  return {
    phones: all
      .filter(({ status }) => status === "verified")
      .map(({ id, friendly_name, created_at }) => ({
        id,
        name: friendly_name || "Phone",
        addedAt: created_at,
      }))
      .sort((a, b) => a.addedAt.localeCompare(b.addedAt)),
    unfinished: all.filter(({ status }) => status !== "verified").map(({ id }) => id),
  };
}

export type CodeCheck = "right" | "wrong" | "too-many" | "too-late" | "unreachable";

function checkOf(error: AuthError): CodeCheck {
  if (error.code === "mfa_verification_failed") return "wrong";
  if (isTooMany(error)) return "too-many";
  // The set-up has to be finished within five minutes, or the login server forgets it.
  if (error.code === "mfa_factor_not_found") return "too-late";
  console.error(`miniblogs: checking a code failed (${error.status ?? "?"} ${error.code ?? "no code"})`);
  return "unreachable";
}

/** Does the code belong to one of these phones? When it does, this session has passed two-step login. */
export async function tryCode(supabase: Client, ids: string[], code: string): Promise<CodeCheck> {
  let answer: CodeCheck = "too-late";
  for (const factorId of ids) {
    const check = () => supabase.auth.mfa.challengeAndVerify({ factorId, code });
    let { error } = await check();
    // Both are about the question, not the code: it is asked anew each time, but it can get
    // old on a slow line, and a server farm can ask and answer from two addresses.
    if (error?.code === "mfa_challenge_expired" || error?.code === "mfa_ip_address_mismatch") {
      ({ error } = await check());
    }
    if (!error) return "right";
    answer = checkOf(error);
    if (answer !== "wrong") return answer;
  }
  return answer;
}

/** People type "123 456", the way the app shows it. */
export const cleanCode = (text: string) => text.replace(/[\s-]/g, "");

export const CODE_PROBLEMS: Record<Exclude<CodeCheck, "right">, string> = {
  wrong:
    "This code is not right. Wait for the next one in the app and type that. If it keeps failing, check that your phone sets its clock by itself.",
  "too-many": "Too many tries. Wait a few minutes, then try again.",
  "too-late": "That took too long, so it was cancelled. Start again.",
  unreachable: "We could not reach the sign-in service. Try again in a minute.",
};
