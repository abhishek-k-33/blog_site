/**
 * The first parts of all addresses that belong to a page, a route or a file of this site.
 * proxy.ts sends everything else to one and the same "page not found". "admin" is left out
 * on purpose. A new folder in app/ has to be added here; lib/pages.test.ts reminds of it.
 */
export const PAGES = [
  "",
  "_next",
  "about",
  "auth",
  "check-email",
  "choose-name",
  "edit",
  "following",
  "forgot",
  "icon.svg",
  "login",
  "me",
  "new-password",
  "opengraph-image",
  "pictures",
  "posts",
  "privacy",
  "profile",
  "search",
  "settings",
  "signup",
  "tags",
  "write",
];

/** "posts" for "/posts/1". Also for "/%70osts/1", which the router reads the same way. */
export function firstPart(pathname: string): string {
  const [, first = ""] = pathname.split("/");
  try {
    return decodeURIComponent(first);
  } catch {
    return first;
  }
}

/** "/opengraph-image" gets letters at its end, and data of a page can end in ".rsc". */
export const isPage = (pathname: string) => {
  const first = firstPart(pathname);
  return PAGES.includes(first) || PAGES.includes(first.replace(/(-[a-z0-9]+|\.rsc)$/, ""));
};
