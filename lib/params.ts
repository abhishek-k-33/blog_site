import { z } from "zod";

/**
 * Everything that comes from the address bar passes through here before it reaches the
 * database. Each function returns a clean value, or null when it cannot be right.
 */

type Param = string | string[] | undefined;
const first = (value: Param) => (Array.isArray(value) ? value[0] : value);

/**
 * Next.js gives a page its path parts still encoded ("site%20news"), but generateMetadata
 * gets them decoded. Decoding twice would break names like "100%", so there is a function
 * for each. A browser test opens such tags, in case this changes.
 */
function decoded(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

const guid = z.guid().transform((id) => id.toLowerCase());
export const idParam = (value: string) => guid.safeParse(value).data ?? null;

const username = z.string().regex(/^[A-Za-z0-9_]{3,30}$/);
export const usernameParam = (value: string) => username.safeParse(value).data ?? null;

/** The same limits as blog.tags. */
const tag = z
  .string()
  .trim()
  .refine((name) => name !== "" && [...name].length <= 40 && !/\p{Cc}/u.test(name));
/** From the already decoded path part, in generateMetadata. */
export const tagName = (value: string | null) => tag.safeParse(value).data ?? null;
/** From the encoded path part, in the page itself. */
export const tagParam = (value: string) => tagName(decoded(value));

export const tagPath = (name: string) => `/tags/${encodeURIComponent(name)}`;

/** The sign-in page, and from there back to this page. */
export const signInPath = (back: string) => `/login?next=${encodeURIComponent(back)}`;

/** Search words: one line, at most 200 characters, which is also what the database reads. */
export const queryParam = (value: Param) =>
  [...(first(value) ?? "").replace(/\p{Cc}+/gu, " ").trim()].slice(0, 200).join("").trim();

export const LAST_PAGE = 50;
const page = z.coerce.number().int().min(1).max(LAST_PAGE);
export const pageParam = (value: Param) => page.safeParse(first(value)).data ?? 1;

/**
 * Where the next page of a list starts: the time and id of the last post shown. The time
 * keeps its microseconds as text, because a JavaScript date would round them off. Always
 * in UTC with a Z: other time zones could be ones that Postgres refuses.
 */
export type Cursor = { publishedAt: string; id: string };
const cursor = z.tuple([z.iso.datetime().refine((time) => /^(19[7-9]|20|21)\d/.test(time)), guid]);

export function cursorParam(value: Param): Cursor | null {
  const parts = (first(value) ?? "").split("_");
  const { data } = cursor.safeParse(parts);
  return data ? { publishedAt: data[0], id: data[1] } : null;
}

export const cursorText = ({ publishedAt, id }: Cursor) => `${publishedAt.replace("+00:00", "Z")}_${id}`;

/**
 * A pattern for Postgres' "~*" that matches exactly this text, in any case. Every sign is
 * written as a number, so nothing in it can act as a pattern. ("ilike" cannot do this: the
 * data API turns every * into a wildcard.)
 */
export const exactly = (text: string) =>
  `^${[...text]
    .map((sign) => {
      if (/^[A-Za-z0-9]$/.test(sign)) return sign;
      const code = sign.codePointAt(0)!.toString(16);
      return code.length <= 4 ? `\\u${code.padStart(4, "0")}` : `\\U${code.padStart(8, "0")}`;
    })
    .join("")}$`;
