import { lengthOf } from "../writing/draft";

/** The rules for the text of a comment. Used on both sides; the database has the last word. */

export const MAX_COMMENT = 2000;
/** The counter shows up when only this many are left. */
export const NEARLY = 200;

/** Plain text: line breaks stay, other control characters and half emoji go. */
export const cleanComment = (text: string) =>
  text
    .toWellFormed()
    .replace(/\r\n?/g, "\n")
    .replace(/[^\P{Cc}\n\t]/gu, "")
    .trim();

/** What is wrong with it, in words, or null. */
export function commentProblem(text: string): string | null {
  if (!/[^\s\p{C}]/u.test(text)) return "Write something first.";
  const over = lengthOf(text) - MAX_COMMENT;
  return over > 0 ? tooLongBy(over) : null;
}

const tooLongBy = (over: number) =>
  `This is ${over} ${over === 1 ? "character" : "characters"} too long. Make it shorter.`;

/** The line under the field. Null while there is plenty of room. */
export function roomLeft(text: string): string | null {
  const left = MAX_COMMENT - lengthOf(cleanComment(text));
  if (left > NEARLY) return null;
  return left < 0 ? tooLongBy(-left) : `${left} ${left === 1 ? "character" : "characters"} left`;
}
