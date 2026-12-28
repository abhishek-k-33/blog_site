import "server-only";
import { parseFragment, serialize } from "parse5";
import sanitizeHtml from "sanitize-html";

/**
 * Cleans the HTML of a post. Anyone with an account can write any HTML straight into the
 * database, so this runs every time a post is shown, and nothing else may put post
 * content on a page.
 *
 * Only what is listed here comes through. No class, style, id, event handler or data
 * attribute survives, and svg, math, iframe and forms are dropped with what is in them.
 */

const TEXT_TAGS = "p br div a b i strong em s u mark small del ins".split(" ");
const BLOCK_TAGS =
  "hr h1 h2 h3 h4 h5 h6 blockquote pre code ul ol li img figure figcaption table thead tbody tr th td".split(
    " ",
  );

/** Dropped together with everything inside them. Other unknown tags only lose the tag. */
const DROP_WITH_CONTENT =
  "script style textarea option select noscript noembed noframes iframe object embed applet template svg math title xmp plaintext audio video canvas".split(
    " ",
  );

const HERE = "https://this-site.invalid";

/**
 * Browsers skip line breaks and control characters inside an address, so "java\nscript:"
 * would still run. They are taken out before looking at it.
 */
const cleanAddress = (value: string | null | undefined) =>
  (value ?? "").replace(/[\u0000-\u001f\u007f-\u009f]+/g, "").trim();

/** A path on this site such as "/posts/1", or null. Never "//other.example" or "/\other.example". */
function sitePath(address: string): string | null {
  if (!address.startsWith("/") || !URL.canParse(address, HERE)) return null;
  const { origin, pathname, search, hash } = new URL(address, HERE);
  return origin === HERE && !pathname.startsWith("//") ? pathname + search + hash : null;
}

const webAddress = (address: string) =>
  /^https?:\/\//i.test(address) && URL.canParse(address) ? new URL(address) : null;

export function safeLink(value: string | null | undefined): string | null {
  const address = cleanAddress(value);
  if (/^mailto:[^:\s]+$/i.test(address)) return address;
  return sitePath(address) ?? webAddress(address)?.href ?? null;
}

export function safeImage(value: string | null | undefined): string | null {
  const address = cleanAddress(value);
  // Never svg: it can hold scripts.
  if (/^data:image\/(png|jpe?g|webp|gif);base64,[a-z0-9+/ ]+=*$/i.test(address)) return address;
  const url = webAddress(address);
  if (url?.protocol === "http:") url.protocol = "https:";
  return sitePath(address) ?? url?.href ?? null;
}

/** "span" is not on the list, so only the text of a bad link stays, and nothing of a bad picture. */
const JUST_TEXT: sanitizeHtml.Tag = { tagName: "span", attribs: {} };

const PAGE_PICTURE = { loading: "lazy", decoding: "async", referrerpolicy: "no-referrer" };
const PAGE_LINK = { rel: "nofollow ugc noopener noreferrer" };

/** The same list for a page and for saving. What only a page needs is not stored in the post. */
const optionsFor = (page: boolean): sanitizeHtml.IOptions => ({
  allowedTags: [...TEXT_TAGS, ...BLOCK_TAGS],
  allowedAttributes: {
    a: ["href", "rel"],
    img: ["src", "alt", "loading", "decoding", "referrerpolicy"],
  },
  nonTextTags: DROP_WITH_CONTENT,
  // A second check by the library, after ours in transformTags.
  allowedSchemes: ["http", "https", "mailto"],
  allowedSchemesByTag: { img: ["https", "data"] },
  allowProtocolRelative: false,
  nestingLimit: 30,
  transformTags: {
    strike: "s",
    a: (_, { href }) => {
      const link = safeLink(href);
      return link ? { tagName: "a", attribs: { href: link, ...(page && PAGE_LINK) } } : JUST_TEXT;
    },
    img: (_, { src, alt = "" }) => {
      const image = safeImage(src);
      if (!image) return JUST_TEXT;
      return { tagName: "img", attribs: { src: image, alt, ...(page && PAGE_PICTURE) } };
    },
  },
});
const forPage = optionsFor(true);
const forStorage = optionsFor(false);

/** The page has its own h1. The headings used in the post become h2, h3 and so on, without gaps. */
function shiftHeadings(html: string): string {
  const used = [...new Set([...html.matchAll(/<h([1-6])>/g)].map((match) => match[1]))].sort();
  return html.replace(
    /<(\/?)h([1-6])>/g,
    (_, slash, level) => `<${slash}h${Math.min(6, used.indexOf(level) + 2)}>`,
  );
}

/** Old editors left empty lines and empty boxes, also where a cover marker was. */
function dropEmpty(html: string): string {
  for (let i = 0; i < 4; i++) {
    const next = html.replace(/<(p|div|figure|figcaption|blockquote|h[1-6])>(?:\s|<br(?: \/)?>)*<\/\1>/g, "");
    if (next === html) break;
    html = next;
  }
  return html;
}

/**
 * Writes the HTML the way a browser builds it. Balanced tags are not enough: a table straight
 * inside a table makes the browser close boxes early, and the closing tags left over would
 * then close the page's own boxes, so the rest of the post lands outside its sheet. One round
 * can cause a new one, so it repeats until nothing changes. Null if that never happens.
 */
function asBrowsersReadIt(html: string): string | null {
  for (let i = 0; i < 10; i++) {
    const next = serialize(parseFragment(html));
    if (next === html) return html;
    html = next;
  }
  return null;
}

/*
 * From here on the HTML is clean: every "<" in it starts a tag from our list, and tags
 * other than "a" and "img" have no attributes. So simple replacing is safe. The classes
 * added here are ours; none can come from a post.
 */
export function cleanPost(content: string): string {
  const html = shiftHeadings(dropEmpty(sanitizeHtml(content, forPage)))
    .replace(/<blockquote>([^]*?)<\/blockquote>/g, (whole, inside: string) =>
      !inside.includes("<blockquote>") && inside.replace(/<[^>]*>/g, "").length <= 160
        ? `<blockquote class="pull">${inside}</blockquote>`
        : whole,
    )
    .replaceAll("<table>", '<div class="table-box" role="region" aria-label="Table" tabindex="0"><table>')
    .replaceAll("</table>", "</table></div>")
    .trim();
  return asBrowsersReadIt(html) ?? justText(content);
}
const justText = (content: string) =>
  sanitizeHtml(content, { allowedTags: [], nonTextTags: DROP_WITH_CONTENT });

/** Before saving. An extra layer: whoever shows a post must still use cleanPost. */
export const cleanForSaving = (content: string) =>
  asBrowsersReadIt(sanitizeHtml(content, forStorage)) ?? justText(content);

/** What the editor starts with: the post as readers see it, without the boxes and classes of the page. */
export const cleanForEditor = (content: string) =>
  asBrowsersReadIt(shiftHeadings(dropEmpty(sanitizeHtml(content, forStorage))).trim()) ?? justText(content);

/** Things that this site never shows, but that an old post may still hold. Publishing a new text removes them. */
export const hasLostParts = (content: string) =>
  /<(iframe|video|audio|embed|object|svg|math)[\s>]/i.test(content);

/** Only words: no pictures, lists, headings, quotes, code or tables. Such a post may be set in big type. */
export const isOnlyWords = (cleanHtml: string) =>
  [...cleanHtml.matchAll(/<([a-z][a-z0-9]*)/g)].every((match) => TEXT_TAGS.includes(match[1]));

/**
 * The plain text as the database counts it (blog_private.html_to_text), for a text whose
 * length the database has not stored yet. A browser test compares the two.
 */
export function plainText(cleanHtml: string): string {
  return cleanHtml
    .replace(/<\/?(?:a|b|i|u|s|strong|em|code|mark|small|del|ins)(?: (?:"[^"]*"|[^">])*)?>/g, "")
    .replace(/<(?:"[^"]*"|[^">])*>/g, " ")
    .replaceAll("&nbsp;", " ")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&")
    .replace(/[\s\u00a0]+/g, " ")
    .trim();
}
