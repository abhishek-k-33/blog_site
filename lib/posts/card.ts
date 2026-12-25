/** How big a post is shown, and how long it takes to read: design/DESIGN.md, part 6. */

export type Kind = "tiny" | "note" | "page";

/** By the length of the plain text. The shorter the post, the bigger the words. */
export const kindOf = (textLength: number): Kind =>
  textLength <= 24 ? "tiny" : textLength <= 140 ? "note" : "page";

/** One-line posts stay one-line on their own page, with smaller words after 60 characters. */
export const isOneLine = (textLength: number) => kindOf(textLength) !== "page";
export const isBigLine = (textLength: number) => textLength <= 60;

const longestWord = (text: string) =>
  text.split(/\s+/).reduce((longest, word) => Math.max(longest, [...word].length), 0);

/**
 * The words on a small sheet and their size. The largest size fits about 8 letters on a
 * line, so a tiny note with a longer word steps down instead of breaking the word.
 */
export function bigWords(text: string): { text: string; size: "t7" | "t6" | "t5" } {
  if (kindOf([...text].length) !== "tiny") return { text, size: "t5" };
  const letters = longestWord(text);
  return { text, size: letters <= 8 ? "t7" : letters <= 12 ? "t6" : "t5" };
}

/**
 * Minutes to read, at 200 words a minute. The second number is for writing without
 * spaces between words, such as Chinese, where the word count says nothing.
 */
export const readingMinutes = (wordCount: number, textLength: number) =>
  Math.max(1, Math.round(Math.max(wordCount / 200, textLength / 1500)));

/** Cuts at a word, with "..." as one character. */
export function shorten(text: string, max: number): string {
  const letters = [...text.trim()];
  if (letters.length <= max) return letters.join("");
  const cut = letters.slice(0, max - 1).join("");
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}\u2026`;
}
