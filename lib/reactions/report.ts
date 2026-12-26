import { cleanComment } from "./comment";
import { lengthOf } from "../writing/draft";

export const REASONS = { spam: "Spam", rude: "Rude or hurtful", other: "Something else" } as const;
export type Reason = keyof typeof REASONS;

/** The database takes 1000 characters, the reason itself included. */
export const MAX_WORDS = 900;

/** What is wrong with the words, or null. */
export function wordsProblem(reason: Reason, words: string): string | null {
  const text = cleanComment(words);
  if (reason === "other" && !/[^\s\p{C}]/u.test(text)) return "Tell us in a few words what is wrong.";
  return lengthOf(text) > MAX_WORDS ? `Use at most ${MAX_WORDS} characters.` : null;
}

export function reportText(reason: Reason, words: string): string {
  const text = cleanComment(words);
  return text ? `${REASONS[reason]}: ${text}` : REASONS[reason];
}
