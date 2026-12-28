import { lengthOf } from "../writing/draft";

/** What the admin's boxes ask for and answer. Used on both sides. */

export type Answer =
  | { done: string }
  | {
      problem: string;
      /** Two-step login is needed again: show the way there. */
      needsCode?: boolean;
      /** There is no phone left at all: show the way to the set-up. */
      setUp?: boolean;
      /** The page is out of date: show it as it is now. */
      stale?: boolean;
      /** The field that has to be changed. */
      field?: string;
      /** Setting up a phone took too long. */
      startAgain?: boolean;
    };

/** A phone that is not finished yet. Only ever in the answer to the one who asked. */
export type NewPhone = { phone: string; picture: string; secret: string };

export const MAX_REASON = 500;
export const MAX_NOTE = 1000;
export const MAX_NOTICE = 300;

/** One line of text, or several: control characters and half emoji go. */
export const cleanText = (text: string) =>
  text
    .toWellFormed()
    .replace(/\r\n?/g, "\n")
    .replace(/[^\P{Cc}\n]/gu, " ")
    .trim();
/** Something that can be seen, not only spaces and invisible signs. */
export const hasWords = (text: string) => /[^\s\p{C}]/u.test(text);

/** What is wrong with a text, or null. */
export function textProblem(text: string, max: number, needed: boolean): string | null {
  if (needed && !hasWords(text)) return "Write something here first.";
  return lengthOf(cleanText(text)) > max ? `Use at most ${max} characters.` : null;
}

/** Coming back from Google, as proof for a new phone, did not work. Never about deleting. */
export const phoneProblem = (problem: unknown) =>
  problem === undefined
    ? null
    : problem === "other-google"
      ? "That was a different Google account, so nothing was changed. Choose the one that belongs to this account."
      : "Google sign-in did not finish, so nothing was changed. Try again.";

export const NOT_KNOWN =
  "We got no answer, so we do not know if this was done. Load this page again before you try once more.";
export const NOT_ADMIN =
  "You are not signed in as the admin any more, so nothing was changed. Load this page again.";
export const NEEDS_CODE = "Two-step login ran out, so nothing was changed.";
export const STALE = "This changed in the meantime, so nothing was done. The page shows it as it is now.";
export const FAILED = "Did not work, and nothing was changed. Try again in a minute.";
