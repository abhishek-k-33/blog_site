/** What a person writes, and what the server answers when it is saved. Used on both sides. */

export type Draft = {
  title: string;
  /** HTML from the editor. The server cleans it before saving and again each time it is shown. */
  content: string;
  coverUrl: string | null;
  coverAlt: string;
  tags: string[];
};
export const EMPTY_DRAFT: Draft = { title: "", content: "", coverUrl: null, coverAlt: "", tags: [] };

/** The limits of blog.posts for new posts. Old ones may be longer; the database knows which. */
export const LIMITS = { title: 200, content: 200_000, coverAlt: 300 } as const;
/** Next.js, Vercel and the browser all manage this. An old post with pictures inside its text can be bigger. */
export const MAX_REQUEST = 1_000_000;

const tagKey = (tags: string[]) =>
  tags
    .map((tag) => tag.toLowerCase())
    .sort()
    .join("\n");

/** Tags have no order and no case of their own: "soup" becomes the "Soup" that is already there. */
export const sameDraft = (a: Draft, b: Draft) =>
  a.title === b.title &&
  a.content === b.content &&
  a.coverUrl === b.coverUrl &&
  (a.coverUrl === null || a.coverAlt === b.coverAlt) &&
  tagKey(a.tags) === tagKey(b.tags);

export type SaveAnswer =
  | { status: "saved"; version: number }
  /** Somebody saved after our version. Nothing was written. */
  | {
      status: "newer";
      version: number;
      draft: Draft;
      published: boolean;
      waiting: boolean;
      losesParts: boolean;
    }
  | { status: "gone" }
  | { status: "signed-out" }
  /** Another account signed in, in another tab. */
  | { status: "other-person" }
  | { status: "paused"; reason: string }
  | { status: "refused"; message: string }
  /** Nobody knows whether it was saved. */
  | { status: "failed" };

/** Postgres counts characters, JavaScript counts emoji twice. */
export const lengthOf = (text: string) => [...text].length;

const number = (n: number) => n.toLocaleString("en-US");

/** The same limits for new and old posts, though an old one may hold more tags than that. */
export const MAX_TAGS = 10;
export const MAX_TAG = 40;

/** What is wrong with the tags, in words, or null. */
export function badTags(tags: string[]): string | null {
  const over = tags.length - MAX_TAGS;
  if (over > 0) {
    return `This post has ${tags.length} tags, and a post can have at most ${MAX_TAGS}. Remove ${over} of them, then we can save it.`;
  }
  const long = tags.find((tag) => lengthOf(tag) > MAX_TAG);
  return long ? `The tag "${long}" is too long. A tag can have at most ${MAX_TAG} characters.` : null;
}

/** What is too long for a new post, in words, or null. */
export function tooLong(draft: Draft): string | null {
  const checks = [
    ["The title", draft.title, LIMITS.title],
    ["The text", draft.content, LIMITS.content],
    ["The description of the cover image", draft.coverAlt, LIMITS.coverAlt],
  ] as const;
  for (const [what, text, limit] of checks) {
    if (text.length <= limit) continue;
    const over = lengthOf(text) - limit;
    if (over > 0) return `${what} is ${number(over)} ${over === 1 ? "character" : "characters"} too long.`;
  }
  return null;
}
