/** Turns answers from Supabase Auth into plain messages that reveal nothing about other accounts. */

type AuthProblem = { code?: string; status?: number; name?: string };

export const TOO_MANY = "Too many tries. Wait a few minutes, then try again.";
export const UNREACHABLE = "We could not reach the sign-in service. Try again in a minute.";

export type SignInProblem = "wrong" | "unconfirmed" | "too-many" | "unreachable";

export function signInProblem(error: AuthProblem): SignInProblem {
  // Supabase says "not confirmed" only after the right password, so this gives nothing away.
  if (error.code === "email_not_confirmed") return "unconfirmed";
  if (isTooMany(error)) return "too-many";
  if (isUnreachable(error)) return "unreachable";
  return "wrong";
}

/** Too many requests from one address. Says nothing about any account. */
export const isTooMany = (error: AuthProblem) =>
  error.code === "over_request_rate_limit" ||
  (error.status === 429 && error.code !== "over_email_send_rate_limit");

/**
 * The email limit is reached. Supabase says this only when it would really send an
 * email, so showing it would tell a stranger whether the address has an account.
 */
export const isEmailLimit = (error: AuthProblem) => error.code === "over_email_send_rate_limit";

export const isUnreachable = (error: AuthProblem) =>
  error.name === "AuthRetryableFetchError" || error.status === 0 || (error.status ?? 0) >= 500;

/** A message for the new password itself, or null when the problem is something else. */
export function passwordProblem(error: AuthProblem): string | null {
  if (error.code === "weak_password") {
    return "This password is too easy to guess. Make it longer, or mix in numbers and signs.";
  }
  if (error.code === "same_password") return "That is your old password. Choose a new one.";
  return null;
}

/** What went wrong with a link, as a short code for the address bar. The page has the words. */
export const LINK_PROBLEMS = {
  expired: "This link is too old or was used already.",
  "other-browser":
    "We could not finish here, because the link was opened in a different browser. If you were confirming your email, that worked: sign in now. For a new password, ask for a new link in this browser.",
  google: "Google sign-in did not finish. Try again, or use your email.",
  closed: "New sign-ups are closed right now. If you already have an account, you can still sign in.",
  unavailable: UNREACHABLE,
} as const;
export type LinkProblem = keyof typeof LINK_PROBLEMS;

export const linkProblemText = (value: unknown): string | null =>
  typeof value === "string" && Object.hasOwn(LINK_PROBLEMS, value)
    ? LINK_PROBLEMS[value as LinkProblem]
    : null;

/** From the `error_code` / `error` that Supabase adds to the callback address. */
export function callbackProblem(
  errorCode: string | null,
  error: string | null,
  google: boolean,
): LinkProblem {
  if (errorCode === "otp_expired") return "expired";
  if (google) return "google";
  return error === "server_error" ? "unavailable" : "expired";
}
