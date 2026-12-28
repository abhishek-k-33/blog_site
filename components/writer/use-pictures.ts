"use client";

import { useEffect, useRef, useState } from "react";
import { ask } from "@/lib/writing/ask";
import { shrinkPicture } from "@/lib/writing/shrink";
import type { RichText } from "./rich-text";
import type { ServerPost } from "./use-server-post";
import type { Writing } from "./use-writing";

const REPLACED = "Another text was loaded, so the picture was not added. Add it again.";

type Options = { server: ServerPost; writing: Writing; setProblem: (problem: string | null) => void };

export type Pictures = ReturnType<typeof usePictures>;

/** Pictures on their way into the text or to the cover. */
export function usePictures({ server, writing, setProblem }: Options) {
  const uploads = useRef(new Set<Promise<void>>());
  const [adding, setAdding] = useState<{ text: number; cover: number }>({ text: 0, cover: 0 });

  /** Gives back the address of the picture in our site, or null after saying what went wrong. */
  const upload = async (file: Blob): Promise<string | null> => {
    const ready = await shrinkPicture(file);
    if ("problem" in ready) {
      setProblem(ready.problem);
      return null;
    }
    // A picture belongs to a post, so the post has to exist first.
    if (!writing.saver()?.state().exists && !(await writing.saveNow(true))) {
      setProblem("We could not save your post, so the picture was not added.");
      return null;
    }
    const answer = await ask<{ status: string; path?: string; message?: string }>(
      `/posts/${server.id()}/pictures`,
      {
        body: ready.picture,
        headers: { "X-Writer": server.userId, "Content-Type": ready.picture.type },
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

  const loadCover = async (file: File) => {
    const loaded = writing.loads();
    setProblem(null);
    setAdding((now) => ({ ...now, cover: 1 }));
    const src = await upload(file);
    if (src && loaded !== writing.loads()) setProblem(REPLACED);
    else if (src) writing.change({ coverUrl: src, coverAlt: "" });
    setAdding((now) => ({ ...now, cover: 0 }));
  };

  // A picture that lands beside the sheet must not replace the page.
  useEffect(() => {
    const drop = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    };
    window.addEventListener("dragover", drop);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", drop);
      window.removeEventListener("drop", drop);
    };
  }, []);

  return {
    adding,
    /** The work itself, to wait for it. Always the same set. */
    running: () => uploads.current,

    addToText: (files: File[], at?: number) => {
      const rich = writing.text();
      if (rich) track(addFiles(rich, files, at));
    },
    addCover: (file: File) => track(loadCover(file)),
    /** Pictures that were pasted from another post get a copy here, or they would go away with that post. */
    copyForeign: (paths: string[]) => {
      const rich = writing.text();
      const here = paths.filter((path) => rich?.has(path));
      if (rich && here.length > 0) track(copyPictures(rich, here));
    },
    sayLeftOut: (count: number) =>
      setProblem(
        `${count === 1 ? "One picture was" : `${count} pictures were`} left out, because ${count === 1 ? "it is" : "they are"} on another website. Save ${count === 1 ? "it" : "them"} on your device, then use the picture button.`,
      ),
  };
}
