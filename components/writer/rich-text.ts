import { createDocument, Editor } from "@tiptap/core";
import { DOMSerializer, type Fragment } from "@tiptap/pm/model";
import { NodeSelection, type EditorState } from "@tiptap/pm/state";
import { isSafeLink } from "@/lib/writing/links";
import { keepsEverything } from "@/lib/writing/compare";
import { cleanPaste } from "./paste";
import { extensions } from "./schema";

/**
 * The text part of the editor. This file brings Tiptap with it, so it is loaded only on the
 * editor pages, and only by writer.tsx.
 */

export type TextState = {
  bold: boolean;
  italic: boolean;
  heading: boolean;
  list: boolean;
  quote: boolean;
  link: string | null;
  /** The chosen picture. */
  picture: { alt: string } | null;
  empty: boolean;
};

type Options = {
  element: HTMLElement;
  html: string;
  editable: boolean;
  /** The text changed. Called with every keystroke, so it must be quick. */
  onChange: () => void;
  /** The cursor moved or the text changed. */
  onState: (state: TextState) => void;
  onLinkKey: () => void;
  onFiles: (files: File[], at: number) => void;
  isOurs: (path: string) => boolean;
  /** Pictures of other posts, in the text already. They need copies: see replacePicture. */
  onForeign: (paths: string[]) => void;
  /** Pictures from other sites that were left out of a paste. */
  onLeftOut: (count: number) => void;
};

export type RichText = ReturnType<typeof createRichText>;

export function createRichText({
  element,
  html,
  editable,
  onChange,
  onState,
  onLinkKey,
  onFiles,
  isOurs,
  onForeign,
  onLeftOut,
}: Options) {
  /** Pictures that belong to this post, also remote ones of old posts: they may be moved around. */
  const known = new Set<string>();
  const remember = () =>
    editor.state.doc.descendants((node) => {
      if (node.type.name === "picture") known.add(node.attrs.src);
    });
  /** Where pictures that are still on their way will go, and how the editor was then. They move along with the text. */
  const places = new Map<symbol, { at: number; then: EditorState }>();
  let inserting = false;
  /** Pasted from another post and not copied yet. The person sees them, but they are not saved. */
  const borrowed = new Set<string>();
  /** What became of pictures from other posts: their copy here, or null when that failed. */
  const copied = new Map<string, string | null>();
  /** Also after Undo brought an old address back. Not a step of its own for Undo. */
  const putCopies = (editor: Editor) => {
    const { tr, doc } = editor.state;
    doc.descendants((node, pos) => {
      if (node.type.name !== "picture" || !copied.has(node.attrs.src)) return;
      const src = copied.get(node.attrs.src);
      if (src) tr.setNodeMarkup(tr.mapping.map(pos), null, { ...node.attrs, src });
      else tr.delete(tr.mapping.map(pos), tr.mapping.map(pos + node.nodeSize));
    });
    if (tr.docChanged) editor.view.dispatch(tr.setMeta("addToHistory", false));
  };
  const filesOf = (data: DataTransfer | null) =>
    [...(data?.files ?? [])].filter((file) => file.type.startsWith("image/"));

  const editor = new Editor({
    element,
    extensions,
    content: html,
    editable,
    injectCSS: false,
    // "- " and "1. " start a list. Other signs stay what they are.
    enableInputRules: ["bulletList", "orderedList"],
    enablePasteRules: false,
    editorProps: {
      attributes: {
        class: "prose",
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": "Your post",
        "aria-describedby": "words-hint",
      },
      transformPastedHTML(pasted) {
        const clean = cleanPaste(pasted, { isOurs, isKnown: (src) => known.has(src) });
        // After the text itself is in.
        if (clean.files.length > 0) setTimeout(() => onFiles(clean.files, editor.state.selection.to));
        if (clean.foreign.length > 0) {
          // One that was in the text before stays there, also when copying fails.
          const missing = clean.foreign.filter((path) => !copied.get(path));
          for (const path of missing) {
            copied.delete(path);
            if (!known.has(path)) borrowed.add(path);
          }
          setTimeout(() => onForeign(missing));
        }
        if (clean.left > 0) onLeftOut(clean.left);
        return clean.html;
      },
      handlePaste(view, event) {
        const files = filesOf(event.clipboardData);
        // Word also sends a picture of the text. Then the text is what was meant.
        const words = event.clipboardData?.getData("text/plain").trim();
        if (files.length === 0 || words) return false;
        onFiles(files, view.state.selection.to);
        return true;
      },
      handleDrop(view, event, _, moved) {
        const files = filesOf(event.dataTransfer);
        if (moved || files.length === 0) return false;
        event.preventDefault();
        const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
        onFiles(files, at?.pos ?? view.state.selection.to);
        return true;
      },
      handleKeyDown(_, event) {
        if (event.key.toLowerCase() !== "k" || !(event.ctrlKey || event.metaKey)) return false;
        event.preventDefault();
        onLinkKey();
        return true;
      },
    },
    onTransaction({ editor, transaction }) {
      // What is typed there meanwhile comes after the picture; the next picture comes after this one.
      const side = inserting ? 1 : -1;
      for (const place of places.values()) place.at = transaction.mapping.map(place.at, side);
      onState(state(editor));
      if (!transaction.docChanged) return;
      onChange();
      if (copied.size > 0) putCopies(editor);
    },
  });

  function state(editor: Editor): TextState {
    const { selection } = editor.state;
    const chosen = selection instanceof NodeSelection && selection.node.type.name === "picture";
    return {
      bold: editor.isActive("bold"),
      italic: editor.isActive("italic"),
      heading: editor.isActive("heading"),
      list: editor.isActive("bulletList") || editor.isActive("orderedList"),
      quote: editor.isActive("blockquote"),
      link: editor.isActive("link") ? String(editor.getAttributes("link").href ?? "") : null,
      picture: chosen ? { alt: String(selection.node.attrs.alt) } : null,
      empty: editor.isEmpty,
    };
  }

  /** Without the empty line that the editor keeps at the end to click on. */
  const tidy = (html: string) => html.replace(/(<p><\/p>)+$/, "");
  /** Like editor.getHTML(), but in a document that is not shown: there, pictures do not load each time. */
  const inert = document.implementation.createHTMLDocument("");
  const written = (content: Fragment) => {
    const box = inert.createElement("div");
    DOMSerializer.fromSchema(editor.schema).serializeFragment(content, { document: inert }, box);
    for (const img of box.querySelectorAll("img")) {
      if (borrowed.has(img.getAttribute("src") ?? "")) img.remove();
    }
    return tidy(box.innerHTML);
  };
  const read = () => written(editor.state.doc.content);
  remember();

  /** Tiptap's own focus() waits for the next frame: letters typed before that would go somewhere else. */
  const act = () => {
    editor.view.focus();
    return editor.chain();
  };

  return {
    html: read,
    state: () => state(editor),
    /** How the editor would write this HTML, to compare it with a text that is open. */
    asWritten: (other: string) => written(createDocument(other, editor.schema).content),
    /** Nothing of the text was lost when the editor read it. */
    complete: keepsEverything(html, read()),
    /** Shows another text. False when the editor could not keep all of it. */
    replace(content: string): boolean {
      // What was on its way belongs to the text that goes away now.
      places.clear();
      borrowed.clear();
      copied.clear();
      editor.commands.setContent(content, { emitUpdate: false });
      remember();
      return keepsEverything(content, read());
    },

    /** Which size the words get. Null when the post is more than plain words. */
    wordCount(): number | null {
      const { doc } = editor.state;
      let words = true;
      doc.descendants((node) => {
        words &&= ["paragraph", "text", "hardBreak"].includes(node.type.name);
        words &&= node.marks.every((mark) => mark.type.name !== "code");
        return words;
      });
      return words ? doc.textBetween(0, doc.content.size, " ", " ").replace(/\s+/g, " ").trim().length : null;
    },

    focus: () => void act().scrollIntoView().run(),
    /** Adds words at the cursor, as if they were typed. */
    type: (words: string) => void act().insertContent({ type: "text", text: words }).run(),
    setEditable: (value: boolean) => editor.setEditable(value, false),
    bold: () => act().toggleBold().run(),
    italic: () => act().toggleItalic().run(),
    heading: () =>
      editor.isActive("heading") ? act().setParagraph().run() : act().setHeading({ level: 2 }).run(),
    list: () =>
      editor.isActive("orderedList") ? act().toggleOrderedList().run() : act().toggleBulletList().run(),
    quote: () => act().toggleBlockquote().run(),

    /** With nothing selected, the address itself becomes the text. */
    setLink(href: string, typed: string) {
      if (!isSafeLink(href)) return;
      if (editor.isActive("link") || !editor.state.selection.empty) {
        act().extendMarkRange("link").setLink({ href }).run();
      } else {
        const text = { type: "text", text: typed, marks: [{ type: "link", attrs: { href } }] };
        act().insertContent(text).unsetMark("link").run();
      }
    },
    removeLink: () => act().extendMarkRange("link").unsetLink().run(),

    /** Remembers a place in the text until its picture is there. */
    holdPlace(at = editor.state.selection.to) {
      const id = Symbol();
      places.set(id, { at, then: editor.state });
      return id;
    },
    /** False when the text was replaced in the meantime, so there is no place for it. */
    addPicture(id: symbol, src: string | null): boolean {
      const place = places.get(id);
      places.delete(id);
      if (!src) return true;
      if (!place) return false;
      known.add(src);
      const { doc, selection } = editor.state;
      // Somebody who went on writing must not find the picture chosen: the next letter would replace it.
      const choose = place.then.doc.eq(doc) && place.then.selection.eq(selection);
      inserting = true;
      editor.commands.insertContentAt(
        Math.min(place.at, doc.content.size),
        { type: "picture", attrs: { src, alt: "" } },
        { updateSelection: false },
      );
      inserting = false;
      if (!choose) return true;
      // Its description can be written at once.
      let found = -1;
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name === "picture" && node.attrs.src === src) found = pos;
      });
      if (found >= 0) editor.commands.setNodeSelection(found);
      return true;
    },
    /**
     * Puts the copy in the place of a picture that belongs to another post. Without a copy the
     * picture goes away, unless it was in this post before the paste.
     */
    replacePicture(from: string, to: string | null) {
      const wasHere = !borrowed.delete(from);
      if (to) known.add(to);
      if (to || !wasHere) copied.set(from, to);
      putCopies(editor);
      onChange();
    },
    has: (src: string) => {
      let found = false;
      editor.state.doc.descendants((node) => {
        found ||= node.type.name === "picture" && node.attrs.src === src;
      });
      return found;
    },
    describePicture: (alt: string) => editor.commands.updateAttributes("picture", { alt }),
    removePicture: () => act().deleteSelection().run(),

    destroy: () => editor.destroy(),
  };
}
