"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createAutosave, type Autosave, type SaveState } from "@/lib/writing/autosave";
import { unsavedCopies, writeCopy, type Copy } from "@/lib/writing/copies";
import { EMPTY_DRAFT, sameDraft, type Draft } from "@/lib/writing/draft";
import { newsOf } from "@/lib/writing/status";
import type { RichText, TextState } from "./rich-text";
import type { Post, ServerPost } from "./use-server-post";

type Options = {
  server: ServerPost;
  /** The post, the draft and what gets lost, as the server made the page. */
  post: Post | null;
  draft: Draft;
  losesParts: boolean;
  /** Says something to screen readers. */
  say: (news: string) => void;
};

export type Writing = ReturnType<typeof useWriting>;

/**
 * What is on the screen and how it gets saved. The text, the fields and the autosave stay
 * together here: every change goes through all three, in this order.
 */
export function useWriting({ server, post, draft, losesParts, say }: Options) {
  // The refs hold what the timers and listeners below need.
  const [fields, setFields] = useState(draft);
  const latest = useRef(draft);

  // The text part, which arrives a moment later than the page.
  const text = useRef<RichText | null>(null);
  const [tools, setTools] = useState<RichText | null>(null);
  const [textState, setTextState] = useState<TextState | null>(null);
  const [lossy, setLossy] = useState(false);
  /** Goes up when another text is loaded as a whole. */
  const loads = useRef(0);

  const saver = useRef<Autosave | null>(null);
  const [save, setSave] = useState<SaveState | null>(null);
  /** The state that is on the screen, for `heard`: news is what differs from it. */
  const shown = useRef(save);
  useLayoutEffect(() => {
    shown.current = save;
  }, [save]);
  const typing = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Another page of the site is open. This one only finishes its work. */
  const gone = useRef(false);

  const [copies, setCopies] = useState<Copy[]>([]);
  /** Text was found that is not saved. It is offered until the first change; then it waits for the next visit. */
  const [touched, setTouched] = useState(false);

  /** Hands the text on the screen to the autosave. Not at every keystroke: long posts take a moment. */
  const pull = useCallback(() => {
    clearTimeout(typing.current);
    if (!text.current) return;
    latest.current = { ...latest.current, content: text.current.html() };
    saver.current?.change(latest.current);
  }, []);
  const changed = useCallback(() => {
    setTouched(true);
    clearTimeout(typing.current);
    typing.current = setTimeout(pull, 250);
  }, [pull]);

  const change = (part: Partial<Draft>) => {
    latest.current = { ...latest.current, ...part };
    setFields(latest.current);
    changed();
  };

  /** Shows another text as a whole. Gives back how the editor writes it. */
  const show = (next: Draft, losesParts = false): Draft => {
    loads.current++;
    const complete = text.current!.replace(next.content);
    setLossy(losesParts || !complete);
    latest.current = { ...next, content: text.current!.html() };
    setFields(latest.current);
    setTextState(text.current!.state());
    return latest.current;
  };

  /** Shows what the server has. */
  const showSaved = (version: number, next: Draft, losesParts?: boolean) =>
    saver.current?.reset(version, show(next, losesParts));

  const heard = (state: SaveState) => {
    if (gone.current) return;
    const news = newsOf(shown.current, state);
    if (news) say(news);
    setSave(state);
    if (state.exists) server.showAddress();
  };

  /** The editor is there: from now on the text is saved. */
  const open = (rich: RichText) => {
    text.current = rich;
    setTools(rich);
    setTextState(rich.state());
    setLossy(losesParts || !rich.complete);

    const saved = { ...draft, content: rich.html() };
    latest.current = { ...latest.current, content: saved.content };
    server.signedInNow();
    saver.current = createAutosave({
      exists: post !== null,
      version: post?.version ?? 0,
      saved,
      send: (next, version) => server.send(next, version, saver.current?.state().exists ?? false),
      onChange: heard,
      keepCopy: (next, { exists, version }) => {
        const where = { exists, version, signedInAt: server.signedInAt() };
        try {
          writeCopy(localStorage, server.copyKey(), where, next);
        } catch {
          // Storage is blocked. Saving on the server still works.
        }
      },
      isOnline: () => navigator.onLine,
    });
    setSave(saver.current.state());
    // A title that was typed before the editor was ready.
    saver.current.change(latest.current);

    try {
      const isSaved = (copy: Draft) => sameDraft({ ...copy, content: rich.asWritten(copy.content) }, saved);
      setCopies(unsavedCopies(localStorage, server.userId, post?.id ?? null, isSaved));
    } catch {
      // Storage is blocked.
    }
  };

  useEffect(() => {
    const hidden = () => {
      if (document.visibilityState !== "hidden") return;
      pull();
      void saver.current?.flush();
    };
    const back = () => saver.current?.retry();
    const focus = () => {
      const now = saver.current?.state();
      if (now?.failed || ["signed-out", "other-person"].includes(now?.problem?.status ?? "")) back();
    };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", hidden);
    window.addEventListener("online", back);
    window.addEventListener("focus", focus);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", hidden);
      window.removeEventListener("online", back);
      window.removeEventListener("focus", focus);
    };
  }, [pull]);

  /** Saves everything now. When that fails, the notice or the status already says why. */
  const saveNow = async (evenEmpty = false) => {
    pull();
    return (await saver.current?.flush({ evenEmpty })) ?? false;
  };

  const copy = copies[0];
  const dropCopy = () => {
    localStorage.removeItem(copy.key);
    setCopies(copies.slice(1));
  };
  const restoreCopy = () => {
    // It never got an answer, so it may exist already. With its own id, no second post can come of it.
    if (!post) server.changeId(copy.postId);
    saver.current?.change(show(copy.draft));
    dropCopy();
  };

  return {
    fields,
    change,
    /** The text changed. Called with every keystroke. */
    changed,
    pull,
    /** Null until the editor is there. */
    tools,
    textState,
    showState: (next: TextState) =>
      setTextState((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next)),
    /** The editor cannot keep all of this text, so it is locked. */
    lossy,
    editAnyway: () => setLossy(false),

    save,
    saveNow,
    showSaved,
    /** Goes on as a new post, with the text that is on the screen. */
    startOver: () => {
      server.changeId(crypto.randomUUID());
      server.nowLive({ published: false, waiting: false });
      pull();
      saver.current?.startOver(EMPTY_DRAFT);
    },

    /** Text that was found and is not saved, until something was changed here. */
    copy: touched ? undefined : copy,
    restoreCopy,
    dropCopy,

    // As it is now, for code that cannot wait for the next render.
    text: () => text.current,
    latest: () => latest.current,
    saver: () => saver.current,
    loads: () => loads.current,

    open,
    /** This page is the one on the screen, or another one is. */
    setGone: (value: boolean) => {
      gone.current = value;
    },
    close: (rich: RichText | undefined) => {
      rich?.destroy();
      if (text.current === rich) text.current = saver.current = null;
    },
  };
}
