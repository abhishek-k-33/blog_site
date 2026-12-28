import { copyKey, keysOf, putText, type Store } from "../writing/copies";

/**
 * Comments that are typed but not posted, in this browser. They have the same kind of name
 * as the safety copies of posts (lib/writing/copies.ts), so signing out or deleting the
 * post removes them too. Each keeps the id its comment will get: when it is sent twice,
 * it is still posted once.
 */

/** "new", or the comment that is answered or changed. */
export type Target = "new" | `reply-${string}` | `edit-${string}`;
export type Note = { key: string; id: string; text: string; at: number };

const PART = "comment";

export const noteKey = (userId: string, postId: string, target: Target, id: string) =>
  copyKey(userId, postId, `${PART}:${target}:${id}`);

/** Empty text removes the note. See writeCopy for `signedInAt`. */
export const writeNote = (store: Store, key: string, signedInAt: number, text: string) =>
  putText(store, key, signedInAt, text.trim() ? { text, at: Date.now() } : null);

function read(store: Store, key: string): Note | null {
  try {
    const { text, at } = JSON.parse(store.getItem(key) ?? "");
    if (typeof text !== "string" || typeof at !== "number") return null;
    return { key, id: key.split(":").at(-1)!, text, at };
  } catch {
    return null;
  }
}

/** The newest note for this place, or null. */
export function findNote(store: Store, userId: string, postId: string, target: Target): Note | null {
  const start = noteKey(userId, postId, target, "");
  return (
    keysOf(store, userId)
      .filter((key) => key.startsWith(start))
      .flatMap((key) => read(store, key) ?? [])
      .sort((a, b) => b.at - a.at)[0] ?? null
  );
}

/** How many comments of this account are only in this browser. */
export const countNotes = (store: Store, userId: string) =>
  keysOf(store, userId).filter((key) => key.split(":")[4] === PART).length;
