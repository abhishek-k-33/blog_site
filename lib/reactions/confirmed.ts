/**
 * When the server last confirmed that an account is signed in. Typed text is only kept in
 * this browser when no sign-out came after that (putText in lib/writing/copies.ts).
 *
 * The time is the browser's own, taken when the page from the server arrives. The server's
 * clock can differ: its time only tells a new page from an old one out of the browser's
 * memory, which confirms nothing.
 */
const last = new Map<string, { page: number; at: number }>();

/** A page for this account arrived. `page` is the server's time when it was made. */
export function pageArrived(userId: string, page: number, at = Date.now()) {
  if (page > (last.get(userId)?.page ?? 0)) last.set(userId, { page, at });
}

/** The server did something for this account, asked at this time. */
export function answerArrived(userId: string, askedAt: number) {
  const known = last.get(userId) ?? { page: 0, at: 0 };
  last.set(userId, { ...known, at: Math.max(known.at, askedAt) });
}

export const confirmedAt = (userId: string) => last.get(userId)?.at ?? 0;
