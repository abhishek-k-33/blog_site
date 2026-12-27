"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ask, jsonHeaders } from "@/lib/writing/ask";
import { load } from "./load";
import type { ServerPost } from "./use-server-post";
import type { Writing } from "./use-writing";

type Options = {
  server: ServerPost;
  writing: Writing;
  /** Pictures are on their way. */
  adding: boolean;
  focusTitle: () => void;
  setProblem: (problem: string | null) => void;
};

/** The two buttons at the top: Publish, with the bird after it, and Preview. */
export function usePublishing({ server, writing, adding, focusTitle, setProblem }: Options) {
  const router = useRouter();
  const { published, waiting } = server;
  const [busy, setBusy] = useState<"publish" | "preview" | null>(null);
  /** The post is published. "flying": the bird is on its way. "landed": the next page is. */
  const [out, setOut] = useState<"flying" | "landed" | null>(null);
  const [titleProblem, setTitleProblem] = useState(false);

  const locked = !writing.tools || writing.lossy || busy === "publish" || out !== null;

  const publish = async () => {
    if (busy || locked) return;
    setProblem(null);
    if (!writing.latest().title.trim()) {
      setTitleProblem(true);
      focusTitle();
      return;
    }
    if (adding) {
      setProblem("A picture is still on its way. Wait a moment, then publish.");
      return;
    }
    writing.pull();
    if (published && !waiting && writing.saver()?.state().clean) {
      setProblem("This post is already public, and you have not changed it since.");
      return;
    }
    setBusy("publish");
    try {
      // Twice at most: an answer that got lost can leave us one version behind.
      for (let i = 0; i < 2; i++) {
        if (!(await writing.saveNow(true))) return;
        const { version } = writing.saver()!.state();
        const answer = await ask<{ status: string }>(`/posts/${server.id()}/publish`, {
          headers: jsonHeaders,
          body: JSON.stringify({ writer: server.userId, version }),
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
        await writing.saver()?.check();
        const now = writing.saver()?.state();
        if (now?.clean && !now.failed && server.isLive().published && !server.isLive().waiting) {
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
    writing.saver()?.stop();
    if (published || matchMedia("(prefers-reduced-motion: reduce)").matches) land();
    else {
      router.prefetch(`/posts/${server.id()}/published`);
      setOut("flying");
    }
  };
  const land = () => {
    setOut("landed");
    router.replace(`/posts/${server.id()}${published ? "?news=published" : "/published"}`);
  };

  const preview = async () => {
    if (busy) return;
    setProblem(null);
    if (adding) {
      setProblem("A picture is still on its way. Wait a moment, then look at the preview.");
      return;
    }
    setBusy("preview");
    // Locked: the preview shows the post as it is, and nothing is written.
    if (writing.lossy || (await writing.saveNow(true))) load(`/edit/${server.id()}/preview`);
    else setBusy(null);
  };

  return {
    busy,
    out,
    /** Nothing can be changed now. */
    locked,
    publish,
    preview,
    land,
    titleProblem,
    forgetTitleProblem: () => setTitleProblem(false),
  };
}
