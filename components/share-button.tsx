"use client";

import { useRef, useState } from "react";
import { Icon } from "./icon";

/** Opens the phone's own share menu. Where there is none, it copies the link and says so. */
export function ShareButton({ title, path }: { title: string; path: string }) {
  const [state, setState] = useState<"ready" | "copied" | "failed">("ready");
  const [url, setUrl] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const share = async () => {
    const link = new URL(path, location.origin).href;
    setUrl(link);
    if (navigator.share) {
      try {
        await navigator.share({ title, url: link });
        return;
      } catch (error) {
        // The visitor closed the menu. Anything else: copy the link instead.
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(link);
      setState("copied");
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setState("ready"), 4000);
    } catch {
      setState("failed");
    }
  };

  return (
    <>
      <button type="button" className="act" onClick={share}>
        <Icon name="share" />
        {state === "copied" ? "Link copied" : "Share"}
      </button>
      <span role="status" className={state === "failed" ? "share-failed" : "sr-only"}>
        {state === "copied" && "Link copied"}
        {state === "failed" && (
          <>
            Copy this link: <span className="select-all wrap-anywhere">{url}</span>
          </>
        )}
      </span>
    </>
  );
}
