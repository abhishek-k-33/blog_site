"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createContext, useContext, useRef, useState } from "react";
import { codePath } from "@/lib/admin/address";
import type { Answer } from "@/lib/admin/words";
import { send } from "./send";

type News = { text: string; bad: boolean };
type Desk = {
  /** Runs an action. Gives back what went wrong, for the box to show, or null when the box can close. */
  run: (input: object) => Promise<Extract<Answer, { problem: string }> | null>;
};

const DeskContext = createContext<Desk | null>(null);
export const useDesk = () => useContext(DeskContext)!;

/**
 * Around everything on an admin page. It has the one line of news: what was just done, or
 * that the page was out of date. The line stays in view and gets the focus, because the
 * button that was pressed is often gone afterwards.
 */
export function Desk({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const line = useRef<HTMLParagraphElement>(null);
  const [news, setNews] = useState<News | null>(null);

  const run: Desk["run"] = async (input) => {
    setNews(null);
    const answer = await send(input);
    const stale = "problem" in answer && answer.stale;
    if ("problem" in answer && !stale) return answer;
    setNews("done" in answer ? { text: answer.done, bad: false } : { text: answer.problem, bad: true });
    router.refresh();
    // After the box is closed, which puts the focus back on its button.
    setTimeout(() => line.current?.focus({ preventScroll: true }), 50);
    return null;
  };

  return (
    <DeskContext value={{ run }}>
      <p
        ref={line}
        tabIndex={-1}
        role={news?.bad ? "alert" : "status"}
        className={news ? `admin-news ${news.bad ? "text-error" : ""}` : "sr-only"}
      >
        {news?.text}
      </p>
      {children}
    </DeskContext>
  );
}

/** What went wrong, and the way to two-step login when that is the reason. */
export function Problem({ answer }: { answer: { problem: string; needsCode?: boolean; setUp?: boolean } }) {
  const path = usePathname();
  const query = useSearchParams().toString();
  return (
    <>
      {answer.problem}
      {(answer.needsCode || answer.setUp) && (
        <>
          {" "}
          <a className="link" href={codePath(query ? `${path}?${query}` : path)}>
            {answer.setUp ? "Set up a phone now" : "Enter a code"}
          </a>
        </>
      )}
    </>
  );
}
