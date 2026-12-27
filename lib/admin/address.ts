import { z } from "zod";
import { queryParam } from "../params";
import { safeNext } from "../auth/safe-next";

/** Everything about the addresses of the admin tab. No secrets here, but keep it off public pages. */

export const SECTIONS = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/posts", label: "Posts" },
  { href: "/admin/old-posts", label: "Old posts" },
  { href: "/admin/comments", label: "Comments" },
  { href: "/admin/reports", label: "Reports" },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/tags", label: "Tags" },
  { href: "/admin/switches", label: "Site switches" },
  { href: "/admin/log", label: "Activity log" },
  { href: "/admin/phones", label: "Two-step login" },
] as const;
export type Section = (typeof SECTIONS)[number]["href"];

/** Rows on a page. */
export const ROWS = 20;

type Param = string | string[] | undefined;
type Query = Record<string, Param>;
const pageNumber = z.coerce.number().int().min(1).max(100_000);

/** What a list shows, from the address. Anything unclear is left out. */
export function listFrom<Show extends string>(query: Query, shows: readonly [Show, ...Show[]]) {
  const show = shows.find((known) => known === query.show) ?? shows[0];
  return {
    show,
    words: queryParam(query.q),
    page: pageNumber.safeParse(query.page).data ?? 1,
    /** One thing only, for links from a report. */
    id: z.guid().safeParse(query.id).data?.toLowerCase() ?? null,
  };
}
export type List = ReturnType<typeof listFrom>;

/** The address of a list. The usual values are left out, so the first page has a short one. */
export function listAddress(path: Section, list: Partial<List>, usual?: string): string {
  const query = new URLSearchParams();
  if (list.show && list.show !== usual) query.set("show", list.show);
  if (list.words) query.set("q", list.words);
  if (list.id) query.set("id", list.id);
  if (list.page && list.page > 1) query.set("page", String(list.page));
  return query.size > 0 ? `${path}?${query}` : path;
}

/** Where to go after the code. Choosing a new password is the one sign-in page that may follow. */
export function afterCode(value: unknown): string {
  if (value === "/new-password") return value;
  const next = safeNext(value);
  return next === "/" || next.startsWith("/admin/code") ? "/admin" : next;
}
export const codePath = (next: string) => `/admin/code?next=${encodeURIComponent(next)}`;
