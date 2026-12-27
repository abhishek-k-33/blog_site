import type { Draft } from "./draft";

/**
 * Safety copies of text that is not saved yet, in this browser. The name of each holds the
 * account and the post, so another account never sees them, and the open page, so two
 * tabs do not overwrite each other's copy.
 */

const START = "miniblogs:text:";
/** When somebody last signed out in this browser. */
const SIGNED_OUT = "miniblogs:signed-out";

export type Copy = {
  key: string;
  postId: string;
  /** The post was on the server. Its version can still be 0, when it comes from the old site. */
  exists: boolean;
  version: number;
  at: number;
  draft: Draft;
};
export type Store = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

export const copyKey = (userId: string, postId: string, page: string) =>
  `${START}${userId}:${postId}:${page}`;

function read(store: Store, key: string): Copy | null {
  try {
    const { exists, version, at, draft } = JSON.parse(store.getItem(key) ?? "");
    const { title, content, coverUrl, coverAlt, tags } = draft;
    const texts = [title, content, coverAlt, coverUrl ?? ""].every((value) => typeof value === "string");
    if (!texts || !Array.isArray(tags) || typeof exists !== "boolean") return null;
    if (typeof version !== "number" || typeof at !== "number") return null;
    return {
      key,
      postId: key.split(":")[3],
      exists,
      version,
      at,
      draft: { title, content, coverUrl: coverUrl ?? null, coverAlt, tags: tags.map(String) },
    };
  } catch {
    return null;
  }
}

type Where = {
  exists: boolean;
  version: number;
  /** When this page last knew that its writer is signed in. */ signedInAt: number;
};

/**
 * Keeps something under a name, or removes it with null. False when the browser has no room
 * or does not allow it, and after a sign-out: a page that is still open in another tab must
 * not leave text behind for the next person.
 */
export function putText(store: Store, key: string, signedInAt: number, value: object | null): boolean {
  try {
    const signedOut = Number(store.getItem(SIGNED_OUT) ?? 0) >= signedInAt;
    if (value && !signedOut) store.setItem(key, JSON.stringify(value));
    else store.removeItem(key);
    return !signedOut;
  } catch {
    return false;
  }
}

export const writeCopy = (store: Store, key: string, where: Where, draft: Draft | null) =>
  putText(
    store,
    key,
    where.signedInAt,
    draft && { exists: where.exists, version: where.version, at: Date.now(), draft },
  );

const keys = (store: Store) =>
  Array.from({ length: store.length }, (_, i) => store.key(i) ?? "").filter((key) => key.startsWith(START));

/** The names of everything that is kept for one account. */
export const keysOf = (store: Store, userId: string) =>
  keys(store).filter((key) => key.startsWith(`${START}${userId}:`));

/** Copies of one post, or with null those of posts that were never saved. Newest first. */
export function findCopies(store: Store, userId: string, postId: string | null): Copy[] {
  return keys(store)
    .filter((key) => key.startsWith(`${START}${userId}:${postId ? `${postId}:` : ""}`))
    .flatMap((key) => read(store, key) ?? [])
    .filter((copy) => postId !== null || !copy.exists)
    .sort((a, b) => b.at - a.at);
}

/** The same, without those that were saved after all: there only the answer was lost. They are removed. */
export const unsavedCopies = (
  store: Store,
  userId: string,
  postId: string | null,
  isSaved: (draft: Draft) => boolean,
): Copy[] =>
  findCopies(store, userId, postId).filter((copy) => {
    const same = isSaved(copy.draft);
    if (same) store.removeItem(copy.key);
    return !same;
  });

/** All copies of one account. Not empty: there is text that is only in this browser. */
export const copiesOf = (store: Store, userId: string): Copy[] =>
  keysOf(store, userId).flatMap((key) => read(store, key) ?? []);

/** The copies of one post, after it was deleted. */
export function clearPost(store: Store, userId: string, postId: string) {
  for (const key of keys(store)) if (key.startsWith(`${START}${userId}:${postId}:`)) store.removeItem(key);
}

/** After signing out: nothing of this account stays, and its open editors write nothing new. */
export function forgetAccount(store: Store, userId: string) {
  store.setItem(SIGNED_OUT, String(Date.now()));
  for (const key of keysOf(store, userId)) store.removeItem(key);
}
