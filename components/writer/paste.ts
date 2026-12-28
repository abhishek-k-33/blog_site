import { ownPicture } from "@/lib/writing/links";

/**
 * Cleans what comes from Word, Google Docs and other pages. The editor itself drops every
 * tag, class and style it does not know. Here is what it cannot know: that a "span" of
 * Google Docs is bold, that a paragraph of Word is a list item, and which pictures may stay.
 */

type Pasted = {
  html: string;
  /** Pictures that came inside the text, to be uploaded like chosen files. */
  files: File[];
  /** Addresses of pictures that belong to other posts of this site. They go away with that post, so this one needs copies. */
  foreign: string[];
  /** Pictures that stay on other websites. They are left out: the other site could change or remove them. */
  left: number;
};

const STYLE = "data-was-style";

type Whose = {
  /** The address of a picture that was uploaded for this very post. */
  isOurs: (path: string) => boolean;
  /** Any other picture that this post has already, such as a remote one of an old post. */
  isKnown: (src: string) => boolean;
};

export function cleanPaste(html: string, { isOurs, isKnown }: Whose): Pasted {
  // Our content policy forbids inline styles, also in a page that is only read. So they get another name first.
  const renamed = html.replace(/<[a-z](?:"[^"]*"|'[^']*'|[^"'>])*>/gi, (tag) =>
    tag.replace(/\sstyle\s*=/gi, ` ${STYLE}=`),
  );
  const page = new DOMParser().parseFromString(renamed, "text/html");
  const { body } = page;
  body
    .querySelectorAll("style, script, title, meta, link, template, noscript")
    .forEach((node) => node.remove());

  wordLists(page);
  for (const node of body.querySelectorAll<HTMLElement>("*")) {
    const style = node.getAttribute(STYLE)?.toLowerCase() ?? "";
    node.removeAttribute(STYLE);
    const weight = /font-weight:\s*([a-z0-9]+)/.exec(style)?.[1];
    if (/^(b|strong)$/i.test(node.tagName)) {
      // Google Docs puts everything in a "b" that is not bold.
      if (weight === "normal" || weight === "400") node.replaceWith(...node.childNodes);
    } else if (node.tagName === "SPAN") {
      if (weight === "bold" || Number(weight) >= 600) wrap(node, "strong");
      if (/font-style:\s*italic/.test(style)) wrap(node, "em");
      if (/text-decoration[a-z-]*:[^;]*line-through/.test(style)) wrap(node, "s");
    }
  }

  const files: File[] = [];
  const foreign = new Set<string>();
  let left = 0;
  for (const img of body.querySelectorAll("img")) {
    const src = img.getAttribute("src") ?? "";
    const own = ownPicture(src, location.origin);
    if (own) {
      img.setAttribute("src", own);
      if (!isOurs(own)) foreign.add(own);
      continue;
    }
    if (isKnown(src)) continue;
    const file = fileFrom(src);
    if (file) files.push(file);
    else if (img.width !== 1 && img.height !== 1) left++;
    img.remove();
  }
  return { html: body.innerHTML, files, foreign: [...foreign], left };
}

function wrap(node: HTMLElement, tag: string) {
  const outer = node.ownerDocument.createElement(tag);
  outer.append(...node.childNodes);
  node.append(outer);
}

/** Word writes a list as paragraphs with a drawn dot or number in front. */
function wordLists(page: Document) {
  let list: HTMLElement | null = null;
  let last: Element | null = null;
  for (const item of page.body.querySelectorAll<HTMLElement>(`p[${STYLE}*="mso-list"]`)) {
    const sign = [...item.querySelectorAll<HTMLElement>(`[${STYLE}]`)].find((span) =>
      /mso-list:\s*ignore/i.test(span.getAttribute(STYLE) ?? ""),
    );
    const tag = /[a-z0-9]+[.)]/i.test(sign?.textContent ?? "") ? "ol" : "ul";
    sign?.remove();
    if (!list || item.previousElementSibling !== last || list.localName !== tag) {
      list = page.createElement(tag);
      item.before(list);
    }
    last = list;
    const li = page.createElement("li");
    li.append(...item.childNodes);
    list.append(li);
    item.remove();
  }
}

/** A picture written out inside the page's text. The content policy does not let fetch() read it. */
function fileFrom(src: string): File | null {
  const [, type, data] = /^data:(image\/(?:png|jpeg|gif|webp));base64,([a-z0-9+/=\s]+)$/i.exec(src) ?? [];
  if (!data) return null;
  try {
    return new File([Uint8Array.from(atob(data), (sign) => sign.charCodeAt(0))], "picture", { type });
  } catch {
    return null;
  }
}
