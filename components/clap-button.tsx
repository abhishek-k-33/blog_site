"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createClaps, MAX_CLAPS, type ClapAnswer, type ClapState } from "@/lib/reactions/claps";
import { NOT_HERE, OTHER_PERSON, PAUSED, SIGNED_OUT } from "@/lib/reactions/words";
import { Icon } from "./icon";
import { ProblemText } from "./problem-text";

type Props = { userId: string; postId: string; mine: number; total: number };

const PROBLEMS: Record<NonNullable<ClapState["problem"]>, string> = {
  failed: "Your last claps did not arrive. Try again in a minute.",
  gone: NOT_HERE,
  "signed-out": SIGNED_OUT,
  "other-person": OTHER_PERSON,
  paused: PAUSED,
};

const claps = (n: number) => `${n} ${n === 1 ? "clap" : "claps"}`;

/** Every press is one clap, up to 50. lib/reactions/claps.ts decides when they are sent. */
export function ClapButton({ userId, postId, mine, total }: Props) {
  const router = useRouter();
  const [state, setState] = useState<ClapState>({ mine, total, problem: null, settled: true });
  /** Counts the presses: a new number starts the motion again. */
  const [presses, setPresses] = useState(0);
  const [bundle] = useState(() =>
    createClaps({
      mine,
      total,
      onChange: setState,
      // The browser keeps the old page for the Back button. This makes it forget the old number.
      onDone: () => router.refresh(),
      send: async (batch) => {
        const response = await fetch(`/posts/${postId}/clap`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ writer: userId, ...batch }),
          keepalive: true, // also when the page is closing
          signal: AbortSignal.timeout(45_000),
        });
        // Our own server refused it. Asking again would not help.
        if ([400, 403].includes(response.status)) return { status: "gone" };
        return (await response.json()) as ClapAnswer;
      },
    }),
  );
  useEffect(() => bundle.sync(mine, total), [bundle, mine, total]);

  useEffect(() => {
    const hidden = () => document.visibilityState === "hidden" && bundle.leave();
    const leave = () => bundle.leave();
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", leave);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, [bundle]);

  const full = state.mine >= MAX_CLAPS;
  return (
    <>
      <button
        type="button"
        className={`act act-clap ${state.mine > 0 ? "on" : ""}`}
        onClick={() => {
          if (bundle.press()) setPresses(presses + 1);
        }}
      >
        <span key={presses} className={presses > 0 ? "clapping" : undefined}>
          <Icon name="clap" />
        </span>
        <span>
          <span className="sr-only">Clap: </span>
          {claps(state.total)}
          {state.mine > 0 && <span className="act-mine">{state.mine} from you</span>}
        </span>
      </button>
      <p role="status" className={state.problem || (full && presses > 0) ? "act-said" : "sr-only"}>
        {state.problem ? (
          <ProblemText
            problem={{ problem: PROBLEMS[state.problem], signedOut: state.problem === "signed-out" }}
            back={`/posts/${postId}`}
          />
        ) : full && presses > 0 ? (
          `That is ${MAX_CLAPS}, the most you can give.`
        ) : (
          presses > 0 && state.settled && `${claps(state.mine)} from you`
        )}
      </p>
    </>
  );
}
