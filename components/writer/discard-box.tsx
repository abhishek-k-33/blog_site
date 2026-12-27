"use client";

import { ask, jsonHeaders } from "@/lib/writing/ask";
import type { Draft } from "@/lib/writing/draft";
import { AskBox } from "../ask-box";
import type { ServerPost } from "./use-server-post";
import type { Writing } from "./use-writing";

type Props = {
  server: ServerPost;
  writing: Writing;
  say: (news: string) => void;
  onNoWayBack: () => void;
  onClose: () => void;
};

/** Asks first, then goes back to the public post. */
export function DiscardBox({ server, writing, say, onNoWayBack, onClose }: Props) {
  const discard = async (): Promise<string | null> => {
    writing.pull();
    // What is on its way has to arrive first, or it would come back afterwards.
    await writing.saver()?.flush();
    const version = writing.saver()?.state().version;
    const answer = await ask<{ status: string; version?: number; draft?: Draft; losesParts?: boolean }>(
      `/posts/${server.id()}/discard`,
      {
        headers: jsonHeaders,
        body: JSON.stringify({ writer: server.userId, version }),
      },
    ).catch(() => ({ status: "failed", version: undefined, draft: undefined, losesParts: undefined }));
    if (answer.status === "done" && answer.draft && answer.version) {
      writing.showSaved(answer.version, answer.draft, answer.losesParts);
      server.nowLive({ waiting: false });
      onClose();
      say("Your changes are gone. This is the public post.");
      return null;
    }
    await writing.saver()?.check();
    if (writing.saver()?.state().problem) {
      onClose();
      return null;
    }
    return "That did not work. Try again in a minute.";
  };

  return (
    <AskBox
      title="Discard your changes?"
      keep="Keep them"
      go="Discard them"
      busyText="Discarding"
      onGo={discard}
      onNoWayBack={onNoWayBack}
      onClose={onClose}
    >
      <p>The public post stays as it is. The changes you did not publish are gone for good.</p>
    </AskBox>
  );
}
