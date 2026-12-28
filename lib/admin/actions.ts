import "server-only";
import { z } from "zod";
import { justUsedGoogle } from "../account/proof";
import { checkPassword, readAccount } from "../account/server";
import { isTooMany, TOO_MANY, UNREACHABLE } from "../auth/errors";
import { writeFlow } from "../auth/flow";
import { siteOrigin } from "../site-origin";
import type { Client } from "../supabase/client";
import { deletedPostTools } from "../supabase/secret";
import type { Admin } from "./account";
import { plural } from "./log";
import { isTitle, removePostPictures } from "./pictures";
import { readPosts } from "./read";
import { cleanCode, CODE_PROBLEMS, MAX_PHONES, readPhones, tryCode } from "./two-step";
import {
  cleanText,
  FAILED,
  MAX_NOTE,
  MAX_NOTICE,
  MAX_REASON,
  NEEDS_CODE,
  NOT_KNOWN,
  STALE,
  textProblem,
  type Answer,
  type NewPhone,
} from "./words";

/*
 * Everything the admin tab can do. app/(admin)/admin/do/route.ts checks who is asking before
 * anything here runs, and the database checks once more. The input says what the page showed
 * ("before", "seen"), so a page that is out of date changes nothing.
 */

const id = z.guid().transform((value) => value.toLowerCase());
const words = z.string().max(20_000).default("");

type Failed = Exclude<Answer, { done: string }>;
const wrong = (field: string, problem: string): Failed => ({ problem, field });
class Refused extends Error {
  constructor(readonly answer: Failed) {
    super("refused");
  }
}
/** A cleaned text from a field, or the answer that says what is wrong with it. */
function needText(text: string, field: string, max: number, needed = true): string {
  const problem = textProblem(text, max, needed);
  if (problem) throw new Refused(wrong(field, problem));
  return cleanText(text);
}

type DatabaseError = { code?: string; message: string };

/** Only codes go to the log, never what somebody wrote. */
function problemOf(what: string, { code, message }: DatabaseError): Failed {
  if (code === "P0002" || code === "PT409") return { problem: STALE, stale: true };
  if (code === "42501" || code?.startsWith("PGRST30")) return { problem: NEEDS_CODE, needsCode: true };
  console.error(`miniblogs: admin ${what} failed (${code || message})`);
  // Without a code there was no answer from the database. It can have worked all the same.
  return { problem: code ? FAILED : NOT_KNOWN };
}

async function call(
  supabase: Client,
  name: string,
  args: Record<string, unknown>,
  known: Record<string, Failed> = {},
): Promise<unknown> {
  const { data, error } = await supabase.rpc(name, args);
  if (!error) return data;
  throw new Refused((error.code && known[error.code]) || problemOf(name, error));
}

/** One action: what it needs, and what it does. */
function action<T extends z.ZodType>(
  input: T,
  run: (admin: Admin, data: z.output<T>) => Promise<Answer | NewPhone | { url: string }>,
) {
  return {
    run: async (admin: Admin, raw: unknown) => {
      const { data, success } = input.safeParse(raw);
      return success ? run(admin, data) : { problem: FAILED };
    },
  };
}

/** One report can have arrived after the page was made, so this says how many there really were. */
const closed = (count: unknown) =>
  Number(count) > 0
    ? ` ${plural(Number(count), "open report")} about it ${Number(count) === 1 ? "was" : "were"} closed. Read them under Reports, Closed.`
    : "";

const LEFT =
  "Some of its pictures could not be removed. Press Remove the pictures in the activity log to try again.";

/** After two-step login. */
const ACTIONS = {
  "hide-post": action(z.object({ id, reason: words, note: words }), async ({ supabase }, data) => {
    const reports = await call(supabase, "admin_hide_post", {
      p_post_id: data.id,
      p_reason: needText(data.reason, "reason", MAX_REASON),
      p_note: needText(data.note, "note", MAX_NOTE, false),
    });
    return {
      done: `Hidden. Only you and the author can see the post now, and the author sees the reason.${closed(reports)}`,
    };
  }),
  "show-post": action(z.object({ id }), async ({ supabase }, data) => {
    await call(supabase, "admin_restore_post", { p_post_id: data.id });
    return { done: "The post is shown again." };
  }),
  feature: action(z.object({ id, on: z.boolean() }), async ({ supabase }, data) => {
    await call(supabase, "admin_set_featured", { p_post_id: data.id, p_featured: data.on });
    return { done: data.on ? "Marked as featured." : "Not featured any more." };
  }),
  "delete-post": action(z.object({ id, title: words }), async ({ supabase }, data) => {
    const tools = deletedPostTools();
    if (!tools) return { problem: "Deleting is not possible: the secret key of the site is missing." };
    const { rows } = await readPosts(supabase, { show: "hidden", words: "", id: data.id, page: 1 });
    const remove = () =>
      removePostPictures(tools, data.id, (what) =>
        console.error(`miniblogs: deleting post ${data.id}: ${what}`),
      );
    const post = rows[0];
    if (!post) {
      // Shown again, or deleted a moment ago in another tab or by a try whose answer got
      // lost. Pictures are only ever found for a post that the log says is deleted.
      return { problem: STALE, stale: true };
    }
    if (!isTitle(data.title, post.title)) return wrong("title", "This is not the title of the post.");
    const { error } = await supabase.rpc("admin_delete_post", { p_post_id: data.id, p_title: post.title });
    if (error) {
      if (error.code) return problemOf("admin_delete_post", error);
      // A lost answer is not a "no": look.
      const again = await readPosts(supabase, { show: "all", words: "", id: data.id, page: 1 }).catch(
        () => null,
      );
      if (again?.rows.length !== 0) return problemOf("admin_delete_post", error);
    }
    const { kept, left } = await remove();
    if (left) return { done: `The post is deleted. ${LEFT}` };
    if (kept === 0) return { done: "The post is deleted for good." };
    return {
      done: `The post is deleted for good. ${plural(kept, "picture")} stayed, because another post shows ${kept === 1 ? "it" : "them"}.`,
    };
  }),
  "remove-pictures": action(z.object({ id }), async (_, data) => {
    const tools = deletedPostTools();
    if (!tools) return { problem: "Not possible: the secret key of the site is missing." };
    const { kept, left } = await removePostPictures(tools, data.id, (what) =>
      console.error(`miniblogs: pictures of the deleted post ${data.id}: ${what}`),
    );
    if (left) return { problem: "The picture storage did not remove them all. Try again in a few minutes." };
    if (kept === 0) return { done: "The pictures are removed." };
    return {
      done: `Nothing more to remove: another post shows ${kept === 1 ? "this picture" : "these pictures"}.`,
    };
  }),
  link: action(z.object({ id, before: id.nullable(), username: words }), async ({ supabase }, data) => {
    const username = data.username.trim().replace(/^@/, "");
    if (!username) return wrong("username", "Write the username first.");
    const none = wrong("username", "Nobody has this username. Look at the Users page for the right one.");
    if (!/^[A-Za-z0-9_]{3,30}$/.test(username)) return none;
    // "_" acts as a pattern in ilike, so the answer is compared once more.
    const { data: people, error } = await supabase
      .from("profiles")
      .select("id, username")
      .ilike("username", username.replaceAll("_", "\\_"));
    if (error) return problemOf("looking for a username", error);
    const person = people.find((one) => one.username.toLowerCase() === username.toLowerCase());
    if (!person) return none;
    if (person.id === data.before) return wrong("username", "The post is linked to this account already.");
    await call(supabase, "admin_link_post_owner", {
      p_post_id: data.id,
      p_before: data.before,
      p_user_id: person.id,
    });
    return { done: `Linked to ${person.username}, who can change the post now.` };
  }),
  unlink: action(z.object({ id, before: id }), async ({ supabase }, data) => {
    await call(supabase, "admin_link_post_owner", {
      p_post_id: data.id,
      p_before: data.before,
      p_user_id: null,
    });
    return { done: "The link is undone. The post belongs to nobody again." };
  }),
  "hide-comment": action(z.object({ id, reason: words, note: words }), async ({ supabase }, data) => {
    const reports = await call(supabase, "admin_hide_comment", {
      p_comment_id: data.id,
      p_reason: needText(data.reason, "reason", MAX_REASON),
      p_note: needText(data.note, "note", MAX_NOTE, false),
    });
    return { done: `Hidden. The person who wrote the comment sees the reason.${closed(reports)}` };
  }),
  "show-comment": action(z.object({ id }), async ({ supabase }, data) => {
    const stillHidden = await call(supabase, "admin_restore_comment", { p_comment_id: data.id });
    return {
      done: stillHidden
        ? "You do not hide the comment any more, but it is not public: the author of the post still hides it. Only they can show it."
        : "The comment is shown again.",
    };
  }),
  dismiss: action(
    z.object({ id, about: z.enum(["post", "comment"]), seen: z.array(id).max(1000), note: words }),
    async ({ supabase }, data) => {
      await call(supabase, "admin_dismiss_reports", {
        p_about: data.about,
        p_item_id: data.id,
        p_seen: data.seen,
        p_note: needText(data.note, "note", MAX_NOTE, false),
      });
      return { done: `Dismissed. The ${data.about} stays as it is.` };
    },
  ),
  pause: action(z.object({ id, reason: words }), async ({ supabase }, data) => {
    const reason = needText(data.reason, "reason", MAX_REASON);
    await call(supabase, "admin_pause_user", { p_user_id: data.id, p_reason: reason });
    return { done: "Paused. They can read, but not write or change anything." };
  }),
  unpause: action(z.object({ id }), async ({ supabase }, data) => {
    await call(supabase, "admin_unpause_user", { p_user_id: data.id });
    return { done: "They can write again." };
  }),
  "rename-tag": action(
    z.object({ id: z.number().int(), before: z.string(), name: words }),
    async ({ supabase }, data) => {
      const name = needText(data.name, "name", 40);
      const posts = await call(
        supabase,
        "admin_rename_tag",
        { p_tag_id: data.id, p_before: data.before, p_name: name },
        {
          "23505": wrong("name", "Another tag has this name already. Use Merge to put them together."),
          "23502": wrong("name", "Write a name first."),
          "23514": wrong("name", "A tag can have at most 40 characters."),
        },
      );
      return { done: `Renamed. ${plural(Number(posts), "post")} changed.` };
    },
  ),
  "merge-tags": action(
    z.object({ id: z.number().int(), before: z.string(), into: words }),
    async ({ supabase }, data) => {
      const into = needText(data.into, "into", 40);
      if (into.toLowerCase() === data.before.toLowerCase()) {
        return wrong("into", "This is the same tag. Write the name of another one.");
      }
      const posts = await call(
        supabase,
        "admin_merge_tags",
        { p_from_id: data.id, p_before: data.before, p_into: into },
        {
          P0002: wrong(
            "into",
            "One of the two tags is not there. Look at the name, and load this page again if it is right.",
          ),
        },
      );
      return { done: `Merged. ${plural(Number(posts), "post")} changed.` };
    },
  ),
  switches: action(
    z.object({
      seen: z.string().max(60),
      signups: z.boolean().optional(),
      comments: z.boolean().optional(),
      notice: words.optional(),
    }),
    async ({ supabase }, data) => {
      // Shown in one line on every page.
      const notice =
        data.notice === undefined
          ? null
          : needText(data.notice, "notice", MAX_NOTICE, false).replace(/\s+/g, " ");
      await call(supabase, "admin_update_settings", {
        p_seen: data.seen,
        p_signups_open: data.signups ?? null,
        p_comments_open: data.comments ?? null,
        p_notice: notice,
      });
      return { done: "Saved. The site uses it from now on." };
    },
  ),
  "remove-phone": action(z.object({ phone: id }), async ({ supabase }, data) => {
    const found = await readPhones(supabase);
    if (found === "gone") return { problem: NEEDS_CODE, needsCode: true };
    if (!found.phones.some((phone) => phone.id === data.phone)) return { problem: STALE, stale: true };
    if (found.phones.length < 2) {
      return { problem: "This is the only phone, so it has to stay. Add another one first." };
    }
    const { error } = await supabase.auth.mfa.unenroll({ factorId: data.phone });
    if (error) {
      if (error.code === "insufficient_aal") return { problem: NEEDS_CODE, needsCode: true };
      console.error(`miniblogs: removing a phone failed (${error.status} ${error.code})`);
      return { problem: isTooMany(error) ? TOO_MANY : NOT_KNOWN };
    }
    // When this login used the code of that very phone, it needs the code of another one now.
    await supabase.auth.refreshSession();
    // Two removals at the same moment, in two windows, can both have seen another phone.
    // Whichever ends last finds none here, so this is always said at least once.
    const now = await readPhones(supabase).catch(() => null);
    if (now === null || now === "gone") {
      return {
        problem:
          "The phone is removed, but we could not check which phones are left. Load this page again and look.",
      };
    }
    if (now.phones.length === 0) {
      console.error("miniblogs: two-step login has no phone left");
      return {
        problem:
          "Careful: the phone is removed, and another one was removed at the same moment, so no phone is left. Until you add one, your password or Google account alone opens the way to the admin tab.",
        setUp: true,
      };
    }
    return { done: "The phone is removed. Its codes do not work any more." };
  }),
};

/** Who may add a phone: the owner of the account, not just whoever sits at an open session. */
async function proveOwner({ supabase, viewer }: Admin, password: string): Promise<Failed | null> {
  const account = await readAccount(supabase).catch(() => null);
  if (!account) return { problem: UNREACHABLE };
  if (account === "gone") return { problem: "This login was ended somewhere else. Sign in again." };
  if (!account.hasPassword) {
    return justUsedGoogle(viewer.amr, Date.now()) ? null : { problem: "Sign in with Google again first." };
  }
  if (!password) return wrong("password", "Write your password.");
  switch (await checkPassword(account, password)) {
    case "right":
      return null;
    case "wrong":
      return wrong("password", "This is not your password.");
    case "too-many":
      return { problem: TOO_MANY };
    case "unreachable":
      return { problem: UNREACHABLE };
  }
}

const code = z.string().max(100).transform(cleanCode);
const isCode = (value: string) => /^\d{6}$/.test(value);
const NOT_A_CODE = wrong("code", "The code has six digits.");

/** Two-step login itself: these work without a code, and check by themselves what they need. */
const LOGIN = {
  /** The answer holds the secret of the new phone. It goes nowhere else. */
  "start-phone": action(
    z.object({ password: z.string().max(1000).default(""), name: words }),
    async (admin, data) => {
      const { supabase, viewer } = admin;
      const refused = await proveOwner(admin, data.password);
      if (refused) return refused;
      const found = await readPhones(supabase);
      if (found === "gone") return { problem: "This login was ended somewhere else. Sign in again." };
      const { phones, unfinished } = found;
      if (phones.length > 0 && viewer.aal !== "aal2") return { problem: NEEDS_CODE, needsCode: true };
      if (phones.length >= MAX_PHONES)
        return { problem: `${MAX_PHONES} phones are enough. Remove one first.` };
      // Left over from a set-up that was not finished. Their secret must not stay usable.
      for (const factorId of unfinished) await supabase.auth.mfa.unenroll({ factorId });

      const wish = needText(data.name, "name", 40, false).replace(/\s+/g, " ") || "My phone";
      const taken = new Set(phones.map(({ name }) => name));
      let name = wish;
      for (let n = 2; taken.has(name); n++) name = `${wish} ${n}`;
      const { data: phone, error } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        issuer: "miniblogs",
        friendlyName: name,
      });
      if (error) {
        if (error.code === "insufficient_aal") return { problem: NEEDS_CODE, needsCode: true };
        console.error(`miniblogs: starting a phone failed (${error.status} ${error.code})`);
        if (error.code === "mfa_totp_enroll_not_enabled") {
          return {
            problem:
              "New phones are switched off in Supabase. supabase/README.md says how to switch them on.",
          };
        }
        return { problem: isTooMany(error) ? TOO_MANY : UNREACHABLE };
      }
      // Comes as "data:image/svg+xml;utf-8,<svg ...>" with signs that not every browser takes.
      const svg = phone.totp.qr_code.replace(/^data:[^,]*,/, "");
      return {
        phone: phone.id,
        picture: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`,
        secret: phone.totp.secret,
      };
    },
  ),
  "finish-phone": action(z.object({ phone: id, code }), async ({ supabase }, data) => {
    if (!isCode(data.code)) return NOT_A_CODE;
    const answer = await tryCode(supabase, [data.phone], data.code);
    if (answer === "right") return { done: "Two-step login is on for this phone." };
    return { ...wrong("code", CODE_PROBLEMS[answer]), startAgain: answer === "too-late" };
  }),
  code: action(z.object({ code }), async ({ supabase }, data) => {
    if (!isCode(data.code)) return NOT_A_CODE;
    const found = await readPhones(supabase);
    if (found === "gone") return { problem: "This login was ended somewhere else. Sign in again." };
    const answer = await tryCode(
      supabase,
      found.phones.map((phone) => phone.id),
      data.code,
    );
    return answer === "right" ? { done: "Right." } : wrong("code", CODE_PROBLEMS[answer]);
  }),
  /** A new Google sign-in, as proof. Coming back changes nothing yet. */
  google: action(z.object({}), async ({ supabase, viewer }) => {
    const origin = await siteOrigin();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${origin}/auth/callback`,
        skipBrowserRedirect: true,
        queryParams: { prompt: "select_account" },
      },
    });
    if (error || !data.url) return { problem: UNREACHABLE };
    await writeFlow({ kind: "phone", user: viewer.id, next: "/", sentAt: 0 }, origin.startsWith("https:"));
    return { url: data.url };
  }),
};

const known = <T extends object>(list: T, name: unknown): name is keyof T =>
  typeof name === "string" && Object.hasOwn(list, name);

/** Runs one action for the admin. Null: there is no such action. */
export async function runAction(admin: Admin, input: unknown): Promise<object | null> {
  const name = z.object({ do: z.string() }).safeParse(input).data?.do;
  try {
    if (known(LOGIN, name)) return await LOGIN[name].run(admin, input);
    if (!known(ACTIONS, name)) return null;
    if (admin.viewer.aal !== "aal2") return { problem: NEEDS_CODE, needsCode: true };
    return await ACTIONS[name].run(admin, input);
  } catch (error) {
    if (error instanceof Refused) return error.answer;
    console.error(`miniblogs: admin ${name}: ${error instanceof Error ? error.message : "unknown problem"}`);
    return { problem: NOT_KNOWN };
  }
}
