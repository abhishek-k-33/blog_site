"use client";

import { useEffect, useRef, useState } from "react";

/** The headline of a page that came by itself: the focus goes there, so screen readers say it. */
export function FocusedHeading({ children }: { children: React.ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <h1 ref={heading} tabIndex={-1} className="w-fit">
      {children}
    </h1>
  );
}

export function CopyLink({ path }: { path: string }) {
  const [state, setState] = useState<"ready" | "copied" | "failed">("ready");
  const [url, setUrl] = useState("");
  const copy = async () => {
    const link = new URL(path, location.origin).href;
    setUrl(link);
    try {
      await navigator.clipboard.writeText(link);
      setState("copied");
    } catch {
      setState("failed");
    }
  };
  return (
    <>
      <button type="button" className="btn" onClick={copy}>
        {state === "copied" ? "Link copied" : "Copy link"}
      </button>
      <span role="status" className={state === "failed" ? "w-full" : "sr-only"}>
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
