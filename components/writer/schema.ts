import { Mark, Node, type Extensions } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { isSafeLink } from "@/lib/writing/links";

/**
 * What a post can consist of in the editor. The toolbar offers only part of it. The rest is
 * here because old posts contain it, and must not lose it when somebody corrects a typo:
 * everything that cleanPost lets through has a place here (compare.ts checks each post).
 */

type Part = Node | Mark;
const parsed = (part: Part, more: { tag: string; attrs?: object }[]) =>
  (part as Node).extend({
    parseHTML() {
      return [...(this.parent?.() ?? []), ...more];
    },
  });

/** Changes to Tiptap's own parts, by name. */
const CHANGED: Record<string, (part: Part) => Part> = {
  // The page has its own h1.
  heading: (part) => parsed(part, [{ tag: "h1", attrs: { level: 2 } }]),
  underline: (part) => parsed(part, [{ tag: "ins" }]),
  // Tiptap allows no bold in code, and no links or line breaks in a block of code. Old posts do.
  code: (part) => (part as Mark).extend({ excludes: "" }),
  codeBlock: (part) =>
    (part as Node).extend({
      content: "(text | hardBreak)*",
      marks: "bold italic strike underline link highlight small",
    }),
  // A list item may start with something other than a paragraph.
  listItem: (part) => (part as Node).extend({ content: "block+" }),
  link: (part) =>
    (part as Mark).extend({
      addAttributes: () => ({ href: { default: null } }),
    }),
};

const Kit = StarterKit.extend({
  addExtensions() {
    return (this.parent?.() ?? []).map((part) => CHANGED[part.name]?.(part as Part) ?? part) as Extensions;
  },
}).configure({
  heading: { levels: [2, 3, 4, 5, 6] },
  link: {
    openOnClick: false,
    autolink: false,
    isAllowedUri: (href) => isSafeLink(href),
    HTMLAttributes: { target: null, rel: null, class: null },
  },
  dropcursor: { color: false, class: "drop-line" },
});

const mark = (name: string, tag: string) =>
  Mark.create({ name, parseHTML: () => [{ tag }], renderHTML: () => [tag, 0] });

type BoxOptions = { content: string; group?: string; isolating?: boolean };
const box = (name: string, tag: string, options: BoxOptions) =>
  Node.create({ name, ...options, parseHTML: () => [{ tag }], renderHTML: () => [tag, 0] });

const Picture = Node.create({
  name: "picture",
  group: "inline",
  inline: true,
  draggable: true,
  addAttributes: () => ({ src: { default: null }, alt: { default: "" } }),
  parseHTML: () => [
    {
      tag: "img[src]",
      getAttrs: (img) => ({ src: img.getAttribute("src"), alt: img.getAttribute("alt") ?? "" }),
    },
  ],
  renderHTML: ({ HTMLAttributes }) => ["img", { ...HTMLAttributes, referrerpolicy: "no-referrer" }],
});

export const extensions: Extensions = [
  Kit,
  Picture,
  mark("highlight", "mark"),
  mark("small", "small"),
  box("figure", "figure", { group: "block", content: "(block | caption)+" }),
  box("caption", "figcaption", { content: "block+" }),
  box("table", "table", { group: "block", content: "row+", isolating: true }),
  box("row", "tr", { content: "(cell | headCell)*" }),
  box("cell", "td", { content: "block+", isolating: true }),
  box("headCell", "th", { content: "block+", isolating: true }),
];
