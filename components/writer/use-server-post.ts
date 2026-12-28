"use client";

import { useRef, useState } from "react";
import { ask, jsonHeaders } from "@/lib/writing/ask";
import { copyKey } from "@/lib/writing/copies";
import { MAX_REQUEST, type Draft, type SaveAnswer } from "@/lib/writing/draft";

export type Post = { id: string; version: number; published: boolean; waiting: boolean; comments: number };
export type ServerPost = ReturnType<typeof useServerPost>;

/** The post as our server knows it: its id, whether readers can see it, and how text gets there. */
export function useServerPost(userId: string, post: Post | null) {
  // The refs hold what timers and listeners need.
  const id = useRef(post?.id ?? "");
  const [savedId, setSavedId] = useState(post?.id ?? "");
  const page = useRef("");
  const [published, setPublished] = useState(post?.published ?? false);
  const [waiting, setWaiting] = useState(post?.waiting ?? false);
  /** The same two, for code that cannot wait for the next render. */
  const live = useRef({ published, waiting });
  /** When the account was last known to be signed in: see writeCopy. */
  const signedInAt = useRef(0);

  const nowLive = (next: Partial<typeof live.current>) => {
    live.current = { ...live.current, ...next };
    setPublished(live.current.published);
    setWaiting(live.current.waiting);
  };

  const send = async (next: Draft, version: number, exists: boolean): Promise<SaveAnswer> => {
    const body = JSON.stringify({ writer: userId, version, exists, ...next });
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

  return {
    userId,
    /** Empty until the post is on the server. */
    savedId,
    published,
    waiting,
    nowLive,
    send,
    id: () => id.current,
    isLive: () => live.current,
    signedInAt: () => signedInAt.current,
    /** The server has just made this page for the account. */
    signedInNow: () => {
      signedInAt.current = Date.now();
    },
    /** The name of this page's safety copy. */
    copyKey: () => copyKey(userId, id.current, page.current),
    /** A new post gets its id here and not on the server, so that no try can make a second post. */
    takeIds: () => {
      id.current ||= crypto.randomUUID();
      page.current ||= crypto.randomUUID();
    },
    changeId: (next: string) => {
      id.current = next;
    },
    /** The post exists now. The address changes without loading anything, so the cursor stays where it is. */
    showAddress: () => {
      if (location.pathname === `/edit/${id.current}`) return;
      window.history.replaceState(null, "", `/edit/${id.current}`);
      setSavedId(id.current);
    },
  };
}
