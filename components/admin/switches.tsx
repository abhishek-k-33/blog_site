"use client";

import { useState } from "react";
import { MAX_NOTICE } from "@/lib/admin/words";
import { useDesk } from "./desk";
import { AskAdmin, type Ask } from "./do-button";

type Props = {
  signups: boolean;
  comments: boolean;
  notice: string;
  /** When they were saved last, as the database says it. A change on an old page is refused. */
  seen: string;
};
type Key = "signups" | "comments" | "notice";

const ASK: Record<"signups" | "comments", Record<"on" | "off", Omit<Ask, "busyText">>> = {
  signups: {
    off: {
      title: "Turn off new sign-ups?",
      children: (
        <p>
          Nobody can make a new account, with an email address or with Google, until you turn it on again.
          People who have an account sign in as always.
        </p>
      ),
      go: "Turn off",
    },
    on: {
      title: "Turn on new sign-ups?",
      children: <p>Then anybody can make an account again.</p>,
      go: "Turn on",
    },
  },
  comments: {
    off: {
      title: "Turn off comments?",
      children: (
        <p>
          Nobody can write or change a comment anywhere on the site, not even you, until you turn it on again.
          Comments that are there stay, and people can still delete their own.
        </p>
      ),
      go: "Turn off",
    },
    on: {
      title: "Turn on comments?",
      children: <p>Then people can comment again, but not under posts whose author closed the comments.</p>,
      go: "Turn on",
    },
  },
};

/** The three switches of the site. Each one asks before it changes. */
export function Switches({ signups, comments, notice, seen }: Props) {
  const { run } = useDesk();
  const [asking, setAsking] = useState<Key | null>(null);

  const ask: Ask | null =
    asking === null
      ? null
      : asking === "notice"
        ? {
            title: notice ? "Change the notice?" : "Show a notice?",
            children: (
              <p>
                It stands at the top of every page, for everybody who opens the site. Plain text, without
                links.
                {notice && " Empty the field to remove it."}
              </p>
            ),
            fields: [
              {
                name: "notice",
                label: "Notice",
                hint: `At most ${MAX_NOTICE} characters.`,
                max: MAX_NOTICE,
                rows: 3,
                start: notice,
                optional: Boolean(notice),
              },
            ],
            go: notice ? "Save notice" : "Show it",
            busyText: "Saving",
          }
        : { ...ASK[asking][(asking === "signups" ? signups : comments) ? "off" : "on"], busyText: "Saving" };

  const row = (key: Key, label: string, on: boolean, now: string) => (
    <label className="check check-text">
      {/* The tick shows what is saved. It changes after the box, when the page is read again. */}
      <input type="checkbox" checked={on} onChange={() => setAsking(key)} aria-describedby={`${key}-now`} />
      <span className="min-w-0">
        <b className="font-semibold">{label}</b>
        <span id={`${key}-now`} className="block text-t1 text-muted">
          {now}
        </span>
      </span>
    </label>
  );

  return (
    <div className="switches">
      {row("signups", "New sign-ups", signups, signups ? "On" : "Off: nobody can make an account")}
      {row("comments", "Comments", comments, comments ? "On" : "Off: nobody can comment")}
      {row("notice", "Notice at the top of the site", notice !== "", notice || "Off")}
      {notice && (
        <button type="button" className="tap" onClick={() => setAsking("notice")}>
          <span>Change notice</span>
        </button>
      )}
      {ask && asking && (
        <AskAdmin
          key={asking}
          ask={ask}
          onClose={() => setAsking(null)}
          onGo={(values) =>
            run({
              do: "switches",
              seen,
              ...(asking === "notice" ? values : { [asking]: asking === "signups" ? !signups : !comments }),
            })
          }
        />
      )}
    </div>
  );
}
