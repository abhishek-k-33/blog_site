import "server-only";
import { isAuthSessionMissingError, type User } from "@supabase/supabase-js";
import { z } from "zod";
import { signInProblem } from "../auth/errors";
import { anonymousClient, type Client } from "../supabase/client";
import type { Summary } from "./words";

export type Account = {
  id: string;
  createdAt: string;
  email: string;
  hasPassword: boolean;
  /** The address of the Google account, "" when Google does not say, null when not connected. */
  google: string | null;
  /** All that Google sent about the person: name, address of the picture and so on. */
  fromGoogle: Record<string, unknown> | null;
};

const identities = z.array(
  z.object({
    provider: z.string(),
    identity_data: z.looseObject({ email: z.string().optional() }).nullish(),
  }),
);

function accountOf(user: User, hasPassword: boolean): Account {
  const ways = identities.parse(user.identities ?? []);
  const google = ways.find(({ provider }) => provider === "google");
  return {
    id: user.id,
    createdAt: user.created_at,
    email: user.email ?? "",
    hasPassword,
    google: google ? (google.identity_data?.email ?? "") : null,
    fromGoogle: google?.identity_data ?? null,
  };
}

/**
 * Asks the login server, not the token: a token still has the old address after a change.
 * "gone": the account is deleted, or only this login was ended somewhere else.
 */
export async function readAccount(supabase: Client): Promise<Account | "gone"> {
  const { data, error } = await supabase.auth.getUser();
  if (data.user) {
    const answer = await supabase.rpc("has_password");
    if (answer.error) {
      throw new Error(`miniblogs: could not look for a password (${answer.error.code || "no code"})`);
    }
    return accountOf(data.user, answer.data === true);
  }
  // Supabase turns "session_not_found" into an error of its own, without a code.
  if (error?.code === "user_not_found" || isAuthSessionMissingError(error)) return "gone";
  throw new Error(`miniblogs: could not read the account (${error?.status ?? "?"} ${error?.code ?? ""})`);
}

export type PasswordCheck = "right" | "wrong" | "too-many" | "unreachable";

/**
 * Is this the password of this account? Tried with a client of its own, so the cookies of
 * the visitor stay as they are, and the session it makes is closed again at once.
 */
export async function checkPassword(account: Account, password: string): Promise<PasswordCheck> {
  const client = anonymousClient();
  if (!client) return "unreachable";
  const { data, error } = await client.auth.signInWithPassword({ email: account.email, password });
  if (error) {
    const problem = signInProblem(error);
    return problem === "unconfirmed" ? "wrong" : problem;
  }
  const leave = () => client.auth.signOut({ scope: "local" });
  if ((await leave()).error) {
    const { error: still } = await leave();
    if (still) console.error(`miniblogs: closing a check session failed (${still.status} ${still.code})`);
  }
  return data.user.id === account.id ? "right" : "wrong";
}

const count = z.number();
const summary = z.array(
  z.object({
    is_owner: z.boolean(),
    posts: count,
    moved_posts: count,
    drafts: count,
    other_comments: count,
    old_posts: count,
    comments: count,
    kept_replies: count,
    claps: count,
    saved: count,
    follows: count,
    pictures: count,
  }),
);

/** What goes and what stays, counted now. */
export async function readSummary(supabase: Client): Promise<Summary & { isOwner: boolean }> {
  const { data, error } = await supabase.rpc("account_summary");
  if (error) throw new Error(`miniblogs: could not count what goes (${error.code || error.message})`);
  const [row] = summary.parse(data);
  return {
    isOwner: row.is_owner,
    posts: row.posts,
    movedPosts: row.moved_posts,
    drafts: row.drafts,
    otherComments: row.other_comments,
    oldPosts: row.old_posts,
    comments: row.comments,
    keptReplies: row.kept_replies,
    claps: row.claps,
    saved: row.saved,
    follows: row.follows,
    pictures: row.pictures,
  };
}
