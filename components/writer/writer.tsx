"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { createAutosave, type Autosave, type SaveState } from "@/lib/writing/autosave";
import { copyKey, findCopies, writeCopy, type Copy } from "@/lib/writing/copies";
import { EMPTY_DRAFT, MAX_REQUEST, sameDraft, type Draft, type SaveAnswer } from "@/lib/writing/draft";
import { linkFrom } from "@/lib/writing/links";
import { shrinkPicture } from "@/lib/writing/shrink";
import { AskBox } from "../ask-box";
import { DeletePost } from "../delete-post";
import { HeaderBar } from "../header-bar";
import { Message } from "../message";
import { ThemeSwitch } from "../theme-switch";
import { CoverField, TagField } from "./extras";
import { FoundNotice, Notice, ProblemNotice } from "./notices";
import { PaperBird } from "./paper-bird";
import type { RichText, TextState } from "./rich-text";
import { Toolbar } from "./toolbar";

type Post = { id: string; version: number; published: boolean; waiting: boolean; comments: number };

type Props = {
  /** The account this page was opened with. */
  userId: string;
  /** Null for a new post. */
  post: Post | null;
  /** Already cleaned. */
  draft: Draft;
  /** Letters in the text, or null when it is more than plain words. Sets the first size. */
  words: number | null;
  /** The old post holds things that this site cannot show. */
  losesParts: boolean;
  /** A new one for every time the server makes this page. */
  drawn?: string;
};

/** The pages that were open already, to know one that Next.js took out of its memory. */
const opened = new Set<string>();

type Size = "t7" | "t5" | "t3";
/** The same steps as on the page of the post (lib/posts/card.ts). */
const sizeFor = (words: number | null, cover: boolean): Size =>
  words === null || cover || words > 140 ? "t3" : words > 60 ? "t5" : "t7";

const jsonHeaders = { "Content-Type": "application/json" };

/** Talks to our own server. Throws when there is no useful answer. */
async function ask<T extends { status: string }>(address: string, init: RequestInit): Promise<T> {
  const response = await fetch(address, { method: "POST", signal: AbortSignal.timeout(30_000), ...init });
  // Surely not done, and it never will be: not the same as no answer.
  if ([400, 403, 413].includes(response.status)) {
    const message =
      response.status === 413
        ? "This is too big for our server."
        : "Our server did not take this. Load this page again, then try once more.";
    return { status: "refused", message } as unknown as T;
  }
  const answer = await response.json();
  if (typeof answer?.status !== "string") throw new Error("no answer");
  return answer;
}

/**
 * A full page load. After the first save the address is /edit/..., but Next.js still has the
 * page as /write, so its own Back button would show an empty editor. It also lets the
 * browser ask before unsaved text is left behind.
 */
const load = (address: string) => window.location.assign(address);

/** The words of some HTML, for a copy to paste somewhere else. */
function wordsOf(html: string) {
  const spaced = html.replace(/<(?:\/(?:p|h[1-6]|li|tr|pre)|br|hr)>/g, "$&\n");
  return new DOMParser().parseFromString(spaced, "text/html").body.textContent.trim();
}

export function Writer({ userId, post, draft, words, losesParts, drawn }: Props) {
  const router = useRouter();
  /** Back or Forward brought this page back as it was then. Its text can be old. */
  const [isOld] = useState(() => drawn !== undefined && opened.has(drawn));

  // The post itself. The refs hold what the timers and listeners below need.
  const id = useRef(post?.id ?? "");
  const [savedId, setSavedId] = useState(post?.id ?? "");
  const page = useRef("");
  const [fields, setFields] = useState(draft);
  const latest = useRef(draft);
  const [published, setPublished] = useState(post?.published ?? false);
  const [waiting, setWaiting] = useState(post?.waiting ?? false);
  /** The same two, for code that cannot wait for the next render. */
  const live = useRef({ published, waiting });
  const nowLive = (next: Partial<typeof live.current>) => {
    live.current = { ...live.current, ...next };
    setPublished(live.current.published);
    setWaiting(live.current.waiting);
  };

  // The text part, which arrives a moment later than the page.
  const holder = useRef<HTMLDivElement>(null);
  const text = useRef<RichText | null>(null);
  const [tools, setTools] = useState<RichText | null>(null);
  const [textState, setTextState] = useState<TextState | null>(null);
  const [size, setSize] = useState<Size>(sizeFor(words, Boolean(draft.coverUrl)));

  const saver = useRef<Autosave | null>(null);
  /** When the account was last known to be signed in: see writeCopy. */
  const signedInAt = useRef(0);
  /** Pictures on their way. */
  const uploads = useRef(new Set<Promise<void>>());
  /** Goes up when another text is loaded as a whole. */
  const loads = useRef(0);
  /** Another page of the site is open. This one only finishes its work. */
  const gone = useRef(false);
  const [save, setSave] = useState<SaveState | null>(null);
  const [said, setSaid] = useState("");
  const [copies, setCopies] = useState<Copy[]>([]);
  /** Text was found that is not saved. It is offered until the first change; then it waits for the next visit. */
  const [touched, setTouched] = useState(false);
  const [lossy, setLossy] = useState(false);

  const [busy, setBusy] = useState<"publish" | "preview" | null>(null);
  /** The post is published. "flying": the bird is on its way. "landed": the next page is. */
  const [out, setOut] = useState<"flying" | "landed" | null>(null);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [titleProblem, setTitleProblem] = useState(false);
  const [adding, setAdding] = useState<{ text: number; cover: number }>({ text: 0, cover: 0 });
  const [linkOpen, setLinkOpen] = useState(false);

  const title = useRef<HTMLTextAreaElement>(null);
  /** The title when Enter was pressed before the editor was there. What comes after it belongs in the text. */
  const titleAtEnter = useRef<string | null>(null);
  const textFiles = useRef<HTMLInputElement>(null);
  const coverFile = useRef<HTMLInputElement>(null);
  const typing = useRef<ReturnType<typeof setTimeout>>(undefined);
  const resizing = useRef<ReturnType<typeof setTimeout>>(undefined);

  const locked = !tools || lossy || busy === "publish" || out !== null;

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
    clearTimeout(resizing.current);
    // Only when typing pauses, so the words do not jump.
    resizing.current = setTimeout(
      () => setSize(sizeFor(text.current?.wordCount() ?? null, Boolean(latest.current.coverUrl))),
      700,
    );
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
    setSize(sizeFor(text.current!.wordCount(), Boolean(next.coverUrl)));
    setTextState(text.current!.state());
    return latest.current;
  };

  // ---- saving ----------------------------------------------------------------

  const send = async (next: Draft, version: number): Promise<SaveAnswer> => {
    const body = JSON.stringify({
      writer: userId,
      version,
      exists: saver.current?.state().exists ?? false,
      ...next,
    });
    const bytes = new Blob([body]).size;
    if (bytes > MAX_REQUEST) {
      return {
        status: "refused",
        message:
          "This post is too big to save. It probably has pictures stored inside its text. Remove some of them, and add them again with the picture button.",
      };
    }
    const sentAt = Date.now();
    const answer = await ask<SaveAnswer & { published?: boolean; waiting?: boolean }>(
      `/posts/${id.current}/save`,
      // Small posts are still sent when the page is closing.
      { headers: jsonHeaders, body, keepalive: bytes < 60_000 },
    );
    if (answer.status === "saved" || answer.status === "newer") {
      signedInAt.current = Math.max(signedInAt.current, sentAt);
      const { published = live.current.published, waiting = published } = answer;
      nowLive({ published, waiting });
    }
    return answer;
  };
  const sendNow = useEffectEvent(send);

  const heard = useEffectEvent((state: SaveState) => {
    if (gone.current) return;
    // Screen readers hear about the first save, about trouble, and when it is over. Not about every save.
    const trouble = (one: SaveState | null) => Boolean(one?.failed || one?.problem);
    if (state.failed && !save?.failed) setSaid("Not saved. We try again by ourselves.");
    else if (state.clean && state.exists && (trouble(save) || !save?.exists)) setSaid("Saved");
    setSave(state);
    // The post exists now. The address changes without loading anything, so the cursor stays where it is.
    if (state.exists && location.pathname !== `/edit/${id.current}`) {
      window.history.replaceState(null, "", `/edit/${id.current}`);
      setSavedId(id.current);
    }
  });

  const start = useEffectEvent((rich: RichText) => {
    text.current = rich;
    setTools(rich);
    setTextState(rich.state());
    setLossy(losesParts || !rich.complete);

    const saved = { ...draft, content: rich.html() };
    latest.current = { ...latest.current, content: saved.content };
    signedInAt.current = Date.now();
    saver.current = createAutosave({
      exists: post !== null,
      version: post?.version ?? 0,
      saved,
      send: (next, version) => sendNow(next, version),
      onChange: (state) => heard(state),
      keepCopy: (next, { exists, version }) => {
        const where = { exists, version, signedInAt: signedInAt.current };
        try {
          writeCopy(localStorage, copyKey(userId, id.current, page.current), where, next);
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
      const found = findCopies(localStorage, userId, post?.id ?? null);
      const useful = found.filter((copy) => {
        // Saved after all: only the answer was lost.
        const same = sameDraft({ ...copy.draft, content: rich.asWritten(copy.draft.content) }, saved);
        if (same) localStorage.removeItem(copy.key);
        return !same;
      });
      setCopies(useful);
    } catch {
      // Storage is blocked.
    }
    const ended = titleAtEnter.current;
    if (ended !== null && !losesParts && rich.complete) {
      const typed = latest.current.title;
      rich.focus();
      if (typed.startsWith(ended) && typed !== ended) {
        rich.type(typed.slice(ended.length));
        change({ title: ended });
      }
    } else if (!post) title.current?.focus();
  });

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
    // A picture that lands beside the sheet must not replace the page.
    const drop = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", hidden);
    window.addEventListener("online", back);
    window.addEventListener("focus", focus);
    window.addEventListener("dragover", drop);
    window.addEventListener("drop", drop);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", hidden);
      window.removeEventListener("online", back);
      window.removeEventListener("focus", focus);
      window.removeEventListener("dragover", drop);
      window.removeEventListener("drop", drop);
    };
  }, [pull]);

  useEffect(() => tools?.setEditable(!locked), [tools, locked]);

  /** Saves everything now. When that fails, the notice or the status already says why. */
  const saveNow = async (evenEmpty = false) => {
    pull();
    return (await saver.current?.flush({ evenEmpty })) ?? false;
  };

  const copyText = async (other: Draft | null) => {
    pull();
    const { title, content } = other ?? latest.current;
    try {
      await navigator.clipboard.writeText(`${title}\n\n${wordsOf(content)}`.trim());
      setSaid(other ? "The newer text is copied" : "Your text is copied");
      setProblem(null);
      setCopied(true);
    } catch {
      setProblem("We could not copy it. Select the text and copy it yourself.");
    }
  };

  // ---- pictures --------------------------------------------------------------

  /** Gives back the address of the picture in our site, or null after saying what went wrong. */
  const upload = async (file: Blob): Promise<string | null> => {
    const ready = await shrinkPicture(file);
    if ("problem" in ready) {
      setProblem(ready.problem);
      return null;
    }
    // A picture belongs to a post, so the post has to exist first.
    if (!saver.current?.state().exists && !(await saveNow(true))) {
      setProblem("We could not save your post, so the picture was not added.");
      return null;
    }
    const answer = await ask<{ status: string; path?: string; message?: string }>(
      `/posts/${id.current}/pictures`,
      {
        body: ready.picture,
        headers: { "X-Writer": userId, "Content-Type": ready.picture.type },
        signal: AbortSignal.timeout(120_000),
      },
    ).catch(() => ({ status: "failed", path: undefined, message: undefined }));
    if (answer.status === "added" && answer.path) return answer.path;
    const because: Record<string, string> = {
      "signed-out": "You are signed out, so the picture was not added. Sign in in a new tab, then try again.",
      "other-person": "Another account is signed in now, so the picture was not added.",
      paused: "Your account is paused, so you cannot add pictures.",
      gone: "This post was deleted somewhere else, so the picture was not added.",
    };
    setProblem(
      answer.message ?? because[answer.status] ?? "The picture was not added. Try again in a minute.",
    );
    return null;
  };

  /** So that nobody leaves the page before it is done without knowing. */
  const track = (task: Promise<void>) => {
    uploads.current.add(task);
    void task.finally(() => uploads.current.delete(task));
  };
  const REPLACED = "Another text was loaded, so the picture was not added. Add it again.";

  const addFiles = async (rich: RichText, files: File[], at?: number) => {
    setProblem(null);
    // One after the other, so they stay in order and a phone does not run out of memory.
    const places = files.map((file) => ({ file, place: rich.holdPlace(at) }));
    setAdding((now) => ({ ...now, text: now.text + files.length }));
    for (const { file, place } of places) {
      const src = await upload(file);
      if (!rich.addPicture(place, src)) setProblem(REPLACED);
      setAdding((now) => ({ ...now, text: now.text - 1 }));
    }
  };

  const addToText = (files: File[], at?: number) => {
    if (text.current && !locked) track(addFiles(text.current, files, at));
  };

  /** Pictures that were pasted from another post get a copy here, or they would go away with that post. */
  const copyPictures = async (rich: RichText, paths: string[]) => {
    setProblem(null);
    setAdding((now) => ({ ...now, text: now.text + paths.length }));
    for (const path of paths) {
      const picture = await fetch(path, { signal: AbortSignal.timeout(30_000) })
        .then((response) => (response.ok ? response.blob() : null))
        .catch(() => null);
      if (!picture) setProblem("The picture was not added. Try again in a minute.");
      rich.replacePicture(path, picture && (await upload(picture)));
      setAdding((now) => ({ ...now, text: now.text - 1 }));
    }
  };

  const addCover = async (file: File) => {
    const loaded = loads.current;
    setProblem(null);
    setAdding((now) => ({ ...now, cover: 1 }));
    const src = await upload(file);
    if (src && loaded !== loads.current) setProblem(REPLACED);
    else if (src) change({ coverUrl: src, coverAlt: "" });
    setAdding((now) => ({ ...now, cover: 0 }));
  };

  const pasteFiles = useEffectEvent((files: File[], at: number) => addToText(files, at));
  const pasteForeign = useEffectEvent((paths: string[]) => {
    const here = paths.filter((path) => text.current?.has(path));
    if (text.current && here.length > 0) track(copyPictures(text.current, here));
  });
  const leftOut = useEffectEvent((count: number) =>
    setProblem(
      `${count === 1 ? "One picture was" : `${count} pictures were`} left out, because ${count === 1 ? "it is" : "they are"} on another website. Save ${count === 1 ? "it" : "them"} on your device, then use the picture button.`,
    ),
  );

  useEffect(() => {
    // The browser's Back button can bring this empty page back under the address of a saved post.
    if (isOld || (!post && location.pathname !== "/write")) {
      location.reload();
      return;
    }
    if (drawn) opened.add(drawn);
    const running = uploads.current;
    gone.current = false;
    const leave = (event: BeforeUnloadEvent) => {
      pull();
      if (running.size > 0 || saver.current?.state().clean === false) event.preventDefault();
    };
    // The browser kept the whole page while another one was open. The post may be newer by now.
    const back = (event: PageTransitionEvent) => {
      if (event.persisted && running.size === 0 && saver.current?.state().clean) location.reload();
    };
    window.addEventListener("beforeunload", leave);
    window.addEventListener("pageshow", back);
    id.current ||= crypto.randomUUID();
    page.current ||= crypto.randomUUID();
    let rich: RichText | undefined;
    let left = false;
    void import("./rich-text").then(
      ({ createRichText }) => {
        if (left) return;
        rich = createRichText({
          element: holder.current!,
          html: draft.content,
          editable: true,
          onChange: changed,
          onState: (next) =>
            setTextState((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next)),
          onLinkKey: () => setLinkOpen(true),
          onFiles: (files, at) => pasteFiles(files, at),
          isOurs: (path) => path.startsWith(`/pictures/${id.current}/`),
          onForeign: (paths) => pasteForeign(paths),
          onLeftOut: (count) => leftOut(count),
        });
        start(rich);
      },
      () => setProblem("The editor did not load. Load this page again."),
    );
    return () => {
      left = true;
      gone.current = true;
      window.removeEventListener("pageshow", back);
      // Going to another page of this site: what is on the screen still gets saved, and so do
      // pictures that are on their way.
      const finish = async () => {
        if (!rich) return;
        pull();
        await saver.current?.flush();
        if (running.size === 0) return;
        await Promise.allSettled(running);
        pull();
        await saver.current?.flush();
      };
      void finish().finally(() => {
        window.removeEventListener("beforeunload", leave);
        rich?.destroy();
        if (text.current === rich) text.current = saver.current = null;
      });
    };
    // The page belongs to one post for as long as it is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- publishing ------------------------------------------------------------

  const publish = async () => {
    if (busy || locked) return;
    setProblem(null);
    if (!latest.current.title.trim()) {
      setTitleProblem(true);
      title.current?.focus();
      return;
    }
    if (adding.text + adding.cover > 0) {
      setProblem("A picture is still on its way. Wait a moment, then publish.");
      return;
    }
    pull();
    if (published && !waiting && saver.current?.state().clean) {
      setProblem("This post is already public, and you have not changed it since.");
      return;
    }
    setBusy("publish");
    try {
      // Twice at most: an answer that got lost can leave us one version behind.
      for (let i = 0; i < 2; i++) {
        if (!(await saveNow(true))) return;
        const { version } = saver.current!.state();
        const answer = await ask<{ status: string }>(`/posts/${id.current}/publish`, {
          headers: jsonHeaders,
          body: JSON.stringify({ writer: userId, version }),
        }).catch(() => ({ status: "failed" }));

        if (answer.status === "done") {
          done();
          return;
        }
        if (answer.status === "no-title") {
          setTitleProblem(true);
          return;
        }
        // Asks what the server has now. That also shows a conflict, a missing session and so on.
        await saver.current?.check();
        const now = saver.current?.state();
        if (now?.clean && !now.failed && live.current.published && !live.current.waiting) {
          done(); // It worked after all: only the answer was lost.
          return;
        }
        if (answer.status !== "moved") {
          if (!now?.problem) setProblem("We could not publish it. Your text is safe. Try again.");
          return;
        }
      }
    } finally {
      setBusy(null);
    }
  };

  const done = () => {
    saver.current?.stop();
    if (published || matchMedia("(prefers-reduced-motion: reduce)").matches) land();
    else {
      router.prefetch(`/posts/${id.current}/published`);
      setOut("flying");
    }
  };
  const land = () => {
    setOut("landed");
    router.replace(`/posts/${id.current}${published ? "?news=published" : "/published"}`);
  };

  const preview = async () => {
    if (busy) return;
    setProblem(null);
    if (adding.text + adding.cover > 0) {
      setProblem("A picture is still on its way. Wait a moment, then look at the preview.");
      return;
    }
    setBusy("preview");
    // Locked: the preview shows the post as it is, and nothing is written.
    if (lossy || (await saveNow(true))) load(`/edit/${id.current}/preview`);
    else setBusy(null);
  };

  const discard = async (): Promise<string | null> => {
    pull();
    // What is on its way has to arrive first, or it would come back afterwards.
    await saver.current?.flush();
    const version = saver.current?.state().version;
    const answer = await ask<{ status: string; version?: number; draft?: Draft; losesParts?: boolean }>(
      `/posts/${id.current}/discard`,
      {
        headers: jsonHeaders,
        body: JSON.stringify({ writer: userId, version }),
      },
    ).catch(() => ({ status: "failed", version: undefined, draft: undefined, losesParts: undefined }));
    if (answer.status === "done" && answer.draft && answer.version) {
      saver.current?.reset(answer.version, show(answer.draft, answer.losesParts));
      nowLive({ waiting: false });
      setAsking(false);
      setSaid("Your changes are gone. This is the public post.");
      return null;
    }
    await saver.current?.check();
    if (saver.current?.state().problem) {
      setAsking(false);
      return null;
    }
    return "That did not work. Try again in a minute.";
  };

  // ---- page ------------------------------------------------------------------

  const status = !save
    ? ""
    : save.problem || save.failed
      ? "Not saved."
      : !save.clean
        ? "Saving"
        : !save.exists
          ? ""
          : !published
            ? "Draft saved"
            : waiting
              ? "Changes saved, not public yet"
              : "";
  const copy = copies[0];
  const dropCopy = () => {
    localStorage.removeItem(copy.key);
    setCopies(copies.slice(1));
  };
  const restore = () => {
    if (!post) {
      // It never got an answer, so it may exist already. With its own id, no second post can come of it.
      id.current = copy.postId;
    }
    saver.current?.change(show(copy.draft));
    dropCopy();
    title.current?.focus();
  };

  // Never the old words, not even for a moment. The page is being loaded again.
  if (isOld) return <main className="wrap studio" aria-busy="true" />;

  return (
    <div
      className="contents"
      onClickCapture={(event) => {
        const link = (event.target as Element).closest("a");
        if (!link || link.target || event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        // A link in the text is text: a click puts the cursor there.
        if (!link.closest(".draft-words")) load(link.href);
      }}
    >
      <HeaderBar>
        <span className="studio-status">
          {status === "Changes saved, not public yet" ? (
            <>
              <span className="max-phone:hidden">{status}</span>
              <span className="phone:hidden">Saved, not public</span>
            </>
          ) : (
            status
          )}
          {save?.failed && (
            <button type="button" className="link" onClick={() => saver.current?.retry()}>
              Try again.
            </button>
          )}
        </span>
        <span className="flex max-phone:hidden">
          <ThemeSwitch />
        </span>
        <button
          type="button"
          className="btn"
          disabled={!tools}
          aria-disabled={busy === "preview" || undefined}
          onClick={preview}
        >
          Preview
        </button>
        <button
          type="button"
          className="btn btn-strong"
          disabled={!tools || lossy}
          aria-disabled={busy === "publish" || undefined}
          onClick={publish}
        >
          {busy === "publish" ? (
            <>
              Publishing
              <span className="dots" aria-hidden="true" />
            </>
          ) : (
            <span>
              Publish<span className={published ? "max-phone:sr-only" : "hidden"}> changes</span>
            </span>
          )}
        </button>
      </HeaderBar>

      <main className="wrap studio">
        <h1 className="sr-only">{post ? "Edit your post" : "Write a post"}</h1>
        <p role="status" className="sr-only">
          {said}
        </p>
        <div className="min-w-0">
          <div className="studio-top">
            {lossy && (
              <Notice
                title="Some parts of this post cannot be edited"
                buttons={
                  <>
                    <button type="button" className="btn" onClick={() => setLossy(false)}>
                      Edit anyway
                    </button>
                    <a className="btn" href={`/posts/${savedId}`}>
                      Leave it as it is
                    </a>
                  </>
                }
              >
                It was made with an older editor. If you change it here, those parts get simpler or go away.
                {published && " Readers see the old one until you publish."}
              </Notice>
            )}
            {save?.problem && (
              <ProblemNotice
                problem={save.problem}
                onKeepMine={() => saver.current?.keepMine()}
                onLoadNewer={() => {
                  if (save.problem?.status === "newer") {
                    saver.current?.reset(
                      save.problem.version,
                      show(save.problem.draft, save.problem.losesParts),
                    );
                  }
                }}
                onCopy={copyText}
                onRetry={() => saver.current?.retry()}
                onStartOver={() => {
                  id.current = crypto.randomUUID();
                  nowLive({ published: false, waiting: false });
                  pull();
                  saver.current?.startOver(EMPTY_DRAFT);
                }}
              />
            )}
            {copy && !touched && !lossy && !save?.problem && (
              <FoundNotice
                copy={copy}
                words={[copy.draft.title, wordsOf(copy.draft.content)]
                  .filter(Boolean)
                  .join(" ")
                  .slice(0, 100)}
                older={copy.version < (post?.version ?? 0)}
                onUse={restore}
                onDrop={dropCopy}
              />
            )}
            {(problem || (copied && save?.problem)) && (
              <div className="studio-line">
                <Message tone={problem ? "error" : "info"}>{problem ?? "Copied."}</Message>
                {problem && (
                  <button type="button" className="link" onClick={() => setProblem(null)}>
                    OK
                  </button>
                )}
              </div>
            )}
            <Toolbar
              text={tools}
              state={textState}
              disabled={locked}
              linkOpen={linkOpen}
              onLink={() => setLinkOpen(!linkOpen)}
              onPicture={() => textFiles.current?.click()}
            />
            {linkOpen && tools && (
              <LinkField text={tools} current={textState?.link ?? null} onClose={() => setLinkOpen(false)} />
            )}
            {textState?.picture && tools && !linkOpen && !locked && (
              <PictureField text={tools} alt={textState.picture.alt} />
            )}
            {adding.text > 0 && (
              <p className="studio-line" role="status">
                Adding the picture
                <span className="dots" aria-hidden="true" />
              </p>
            )}
          </div>

          <section className="sheet draft" data-size={size} aria-label="Your sheet">
            <div className="draft-title" data-text={fields.title}>
              <textarea
                ref={title}
                rows={1}
                aria-label="Title"
                placeholder="Title"
                autoComplete="off"
                enterKeyHint="next"
                value={fields.title}
                readOnly={lossy || busy === "publish"}
                aria-invalid={titleProblem || undefined}
                aria-describedby={titleProblem ? "title-problem" : undefined}
                onChange={({ target }) => {
                  setTitleProblem(false);
                  change({ title: target.value.replace(/[\r\n]+/g, " ") });
                }}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                  event.preventDefault();
                  if (text.current) text.current.focus();
                  else titleAtEnter.current ??= latest.current.title;
                }}
              />
            </div>
            {titleProblem && (
              <p id="title-problem" className="title-problem" role="alert">
                Give your post a title first.
              </p>
            )}
            <div
              className="draft-words"
              data-empty={(textState?.empty ?? !draft.content) || undefined}
              aria-busy={!tools}
              onClick={(event) => event.target === event.currentTarget && text.current?.focus()}
            >
              {/* The words themselves until the editor is ready. Cleaned on the server. */}
              {!tools && (
                <div className="ProseMirror prose" dangerouslySetInnerHTML={{ __html: draft.content }} />
              )}
              <div ref={holder} className="contents" />
            </div>
            <p id="words-hint" className="sr-only">
              Press Control and B for bold, I for italic, K for a link.
            </p>
          </section>
        </div>

        <aside className="extras" aria-label="Tags and cover image">
          <TagField draft={fields} disabled={locked} onChange={change} />
          <CoverField
            draft={fields}
            disabled={locked}
            busy={adding.cover > 0}
            onChange={change}
            onChoose={() => coverFile.current?.click()}
          />
          {savedId && save?.problem?.status !== "gone" && (
            <div className="pair">
              {published && waiting && (
                <button type="button" className="btn" disabled={locked} onClick={() => setAsking(true)}>
                  Discard changes
                </button>
              )}
              <DeletePost
                userId={userId}
                id={savedId}
                title={fields.title}
                draft={!published}
                comments={post?.comments ?? 0}
                onDeleted={() => saver.current?.stop()}
              />
            </div>
          )}
        </aside>

        <input
          ref={textFiles}
          type="file"
          accept="image/*"
          multiple
          hidden
          aria-label="Pictures for the text"
          onChange={({ target }) => {
            addToText([...(target.files ?? [])]);
            target.value = "";
          }}
        />
        <input
          ref={coverFile}
          type="file"
          accept="image/*"
          hidden
          aria-label="Cover image file"
          onChange={({ target }) => {
            if (target.files?.[0]) track(addCover(target.files[0]));
            target.value = "";
          }}
        />
      </main>

      {asking && (
        <AskBox
          title="Discard your changes?"
          keep="Keep them"
          go="Discard them"
          busyText="Discarding"
          onGo={discard}
          onNoWayBack={() => title.current?.focus()}
          onClose={() => setAsking(false)}
        >
          <p>The public post stays as it is. The changes you did not publish are gone for good.</p>
        </AskBox>
      )}
      {out === "flying" && <PaperBird onEnd={land} />}
      {out === "landed" && !published && <div className="bird-sky" aria-hidden="true" />}
    </div>
  );
}

type FieldProps = { text: RichText };

/** Where a link goes. Stands under the toolbar, so the words it is for stay in view. */
function LinkField({ text, current, onClose }: FieldProps & { current: string | null; onClose: () => void }) {
  const [typed, setTyped] = useState(current ?? "");
  const [wrong, setWrong] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.select(), []);

  const close = () => {
    onClose();
    text.focus();
  };
  const use = () => {
    const href = linkFrom(typed);
    if (!href) {
      setWrong(true);
      input.current?.focus();
      return;
    }
    text.setLink(href, typed.trim());
    onClose();
  };
  return (
    <form
      className="studio-field"
      onSubmit={(event) => {
        event.preventDefault();
        use();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") close();
      }}
    >
      <label htmlFor="link">Link address</label>
      <input
        ref={input}
        id="link"
        className="input"
        inputMode="url"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        placeholder="https://"
        value={typed}
        aria-invalid={wrong || undefined}
        aria-describedby={wrong ? "link-problem" : undefined}
        onChange={({ target }) => {
          setTyped(target.value);
          setWrong(false);
        }}
      />
      <button type="submit" className="btn">
        {current ? "Change link" : "Add link"}
      </button>
      {current ? (
        <button
          type="button"
          className="btn"
          onClick={() => {
            text.removeLink();
            onClose();
          }}
        >
          Remove
        </button>
      ) : (
        <button type="button" className="btn" onClick={close}>
          Cancel
        </button>
      )}
      {wrong && (
        <p id="link-problem" role="alert">
          Write a web address, like example.com.
        </p>
      )}
    </form>
  );
}

/** The description of the chosen picture. It is part of the text, so it is saved like the rest. */
function PictureField({ text, alt }: FieldProps & { alt: string }) {
  return (
    <div className="studio-field">
      <label htmlFor="alt">What is in the picture?</label>
      <input
        id="alt"
        className="input"
        value={alt}
        maxLength={300}
        autoComplete="off"
        aria-describedby="alt-hint"
        onChange={({ target }) => text.describePicture(target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== "Escape") return;
          event.preventDefault();
          text.focus();
        }}
      />
      <button type="button" className="btn" onClick={text.removePicture}>
        Remove picture
      </button>
      <p id="alt-hint">For people who cannot see it. You can leave it empty.</p>
    </div>
  );
}
