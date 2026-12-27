"use client";

import { useState } from "react";
import { Message } from "@/components/message";

const FAILED = "We could not make the file. Try again in a minute.";

/** Null when the file is saved. The browser gets it only once all of it is here. */
async function download(form: HTMLFormElement): Promise<string | null> {
  const answer = await fetch(form.action, { method: "POST", body: new FormData(form) });
  const isFile = answer.headers.get("content-type")?.startsWith("application/json");
  if (!answer.ok || !isFile) {
    const text = answer.headers.get("content-type")?.startsWith("text/plain") ? await answer.text() : "";
    return text || FAILED;
  }
  const address = URL.createObjectURL(await answer.blob());
  const link = document.createElement("a");
  link.href = address;
  link.download =
    /filename="([^"]+)"/.exec(answer.headers.get("content-disposition") ?? "")?.[1] ?? "miniblogs.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(address), 60_000);
  return null;
}

/** Without JavaScript the form still works: the browser then saves the answer itself. */
export function DownloadData({ userId }: { userId: string }) {
  const [state, setState] = useState<"ready" | "busy" | "done">("ready");
  const [problem, setProblem] = useState<string | null>(null);
  const busy = state === "busy";

  return (
    <form
      method="post"
      action="/settings/data"
      encType="multipart/form-data"
      onSubmit={(event) => {
        event.preventDefault();
        if (busy) return;
        setState("busy");
        setProblem(null);
        void download(event.currentTarget)
          .catch(() => FAILED)
          .then((wrong) => {
            setProblem(wrong);
            setState(wrong ? "ready" : "done");
          });
      }}
    >
      <input type="hidden" name="user" value={userId} />
      <button type="submit" className="btn" aria-disabled={busy || undefined}>
        {busy ? "Collecting" : "Download my data"}
        {busy && <span className="dots" aria-hidden="true" />}
      </button>
      {(problem || state === "done") && (
        <div className="mt-3">
          {problem ? (
            <Message tone="error">{problem}</Message>
          ) : (
            <Message>The file is in your downloads.</Message>
          )}
        </div>
      )}
    </form>
  );
}
