import { isPicturePath } from "./picture";

/** The address a person typed, ready to use, or null when it is none. The server checks it again. */
export function linkFrom(typed: string): string | null {
  const text = typed.replace(/[\u0000-\u0020\u007f-\u009f]+/g, "");
  if (/^mailto:[^:]+@[^:]+$/i.test(text)) return text;
  if (/^[^\s/:@]+@[^\s/:@]+\.[^\s/:@]+$/.test(text)) return `mailto:${text}`;
  if (/^[/\\]/.test(text)) return /^\/(?![/\\])/.test(text) ? text : null;
  const full = /^https?:\/\//i.test(text) ? text : `https://${text}`;
  if (/^[a-z][a-z0-9+.-]*:/i.test(text) && full !== text && !/^[^/:]+\.[^/:]+:\d+(\/|$)/.test(text))
    return null;
  if (!URL.canParse(full)) return null;
  const { hostname, href } = new URL(full);
  return hostname.includes(".") || hostname === "localhost" ? href : null;
}

/** Links that are in a post already are kept as they are, if they are harmless. */
export const isSafeLink = (href: string | null | undefined) =>
  /^(https?:\/\/|mailto:|\/(?![/\\]))/i.test(href ?? "");

/** One of our own pictures, also when it was copied with its whole address. */
export function ownPicture(src: string, origin: string): string | null {
  if (!URL.canParse(src, origin)) return null;
  const url = new URL(src, origin);
  return url.origin === origin && isPicturePath(url.pathname) ? url.pathname : null;
}
