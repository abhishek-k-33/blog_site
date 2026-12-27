"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { RichText } from "./rich-text";
import type { Pictures } from "./use-pictures";
import type { ServerPost } from "./use-server-post";
import type { Writing } from "./use-writing";

/** The pages that were open already, to know one that Next.js took out of its memory. */
const opened = new Set<string>();

type Options = {
  server: ServerPost;
  writing: Writing;
  pictures: Pictures;
  isNew: boolean;
  /** The text to start with. */
  html: string;
  /** A new one for every time the server makes this page. */
  drawn?: string;
  onReady: (rich: RichText) => void;
  onFiles: (files: File[], at: number) => void;
  onLinkKey: () => void;
  setProblem: (problem: string) => void;
};

/** Loads the editor when the page opens, and finishes the work when the page is left. */
export function useOpenEditor(options: Options) {
  const { server, writing, pictures, isNew, html, drawn, onLinkKey, setProblem } = options;
  /** Back or Forward brought this page back as it was then. Its text can be old. */
  const [isOld] = useState(() => drawn !== undefined && opened.has(drawn));
  const holder = useRef<HTMLDivElement>(null);

  const start = useEffectEvent(options.onReady);
  const pasteFiles = useEffectEvent(options.onFiles);
  const pasteForeign = useEffectEvent(pictures.copyForeign);
  const leftOut = useEffectEvent(pictures.sayLeftOut);

  useEffect(() => {
    // The browser's Back button can bring this empty page back under the address of a saved post.
    if (isOld || (isNew && location.pathname !== "/write")) {
      location.reload();
      return;
    }
    if (drawn) opened.add(drawn);
    const running = pictures.running();
    writing.setGone(false);
    const leave = (event: BeforeUnloadEvent) => {
      writing.pull();
      if (running.size > 0 || writing.saver()?.state().clean === false) event.preventDefault();
    };
    // The browser kept the whole page while another one was open. The post may be newer by now.
    const back = (event: PageTransitionEvent) => {
      if (event.persisted && running.size === 0 && writing.saver()?.state().clean) location.reload();
    };
    window.addEventListener("beforeunload", leave);
    window.addEventListener("pageshow", back);
    server.takeIds();
    let rich: RichText | undefined;
    let left = false;
    void import("./rich-text").then(
      ({ createRichText }) => {
        if (left) return;
        rich = createRichText({
          element: holder.current!,
          html,
          editable: true,
          onChange: writing.changed,
          onState: writing.showState,
          onLinkKey,
          onFiles: (files, at) => pasteFiles(files, at),
          isOurs: (path) => path.startsWith(`/pictures/${server.id()}/`),
          onForeign: (paths) => pasteForeign(paths),
          onLeftOut: (count) => leftOut(count),
        });
        start(rich);
      },
      () => setProblem("The editor did not load. Load this page again."),
    );
    return () => {
      left = true;
      writing.setGone(true);
      window.removeEventListener("pageshow", back);
      // Going to another page of this site: what is on the screen still gets saved, and so do
      // pictures that are on their way.
      const finish = async () => {
        if (!rich) return;
        writing.pull();
        await writing.saver()?.flush();
        if (running.size === 0) return;
        await Promise.allSettled(running);
        writing.pull();
        await writing.saver()?.flush();
      };
      void finish().finally(() => {
        window.removeEventListener("beforeunload", leave);
        writing.close(rich);
      });
    };
    // The page belongs to one post for as long as it is open. Everything used from the first
    // render reads what is there now, and not what was there then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { isOld, holder };
}
