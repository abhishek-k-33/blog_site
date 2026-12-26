import { lengthOf, MAX_TAG, MAX_TAGS } from "./draft";

/** The same cleaning as blog_private.clean_tag. */
const cleanTag = (text: string) =>
  text
    .replace(/[\p{Cc}\s]+/gu, " ")
    .replace(/^[ #]+/, "")
    .trim();

/** Adds what was typed or pasted: one tag, or several with commas between them. */
export function addTags(tags: string[], typed: string): { tags: string[]; problem: string | null } {
  const result = [...tags];
  for (const tag of typed.split(/[,\n]/).map(cleanTag)) {
    if (!tag || result.some((other) => other.toLowerCase() === tag.toLowerCase())) continue;
    if (lengthOf(tag) > MAX_TAG) {
      return { tags: result, problem: `A tag can have at most ${MAX_TAG} characters.` };
    }
    if (result.length >= MAX_TAGS)
      return { tags: result, problem: `A post can have at most ${MAX_TAGS} tags.` };
    result.push(tag);
  }
  return { tags: result, problem: null };
}
