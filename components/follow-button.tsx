"use client";

import { setFollowing } from "@/app/(site)/reactions";
import { ProblemText } from "./problem-text";
import { useToggle } from "./use-toggle";

type Props = {
  userId: string;
  personId: string;
  name: string;
  following: boolean;
  /** The page this button is on, to come back to after signing in. */
  path: string;
};

export function FollowButton({ userId, personId, name, following, path }: Props) {
  const { on, problem, busy, pressed, press } = useToggle(following, (on) =>
    setFollowing({ user: userId, id: personId, on }),
  );
  return (
    <div className="follow">
      <button type="button" className="btn" onClick={press}>
        {on ? "Following" : "Follow"}
        <span className="sr-only"> {name}</span>
      </button>
      <p role="status" className={problem ? "act-said" : "sr-only"}>
        {problem && <ProblemText problem={problem} back={path} />}
        {pressed &&
          !busy &&
          !problem &&
          (on ? `You follow ${name} now` : `You do not follow ${name} any more`)}
      </p>
    </div>
  );
}

const focusIt = (element: HTMLElement | null) => element?.focus();

/**
 * For somebody who became private: you can stop following them, but not start again.
 * `personId` is null when you do not follow them.
 */
export function Unfollow({
  userId,
  personId,
  name,
  path,
}: Pick<Props, "userId" | "name" | "path"> & { personId: string | null }) {
  const { on, problem, busy, pressed, press } = useToggle(personId !== null, (on) =>
    setFollowing({ user: userId, id: personId, on }),
  );
  if (!on && !busy) {
    // The button is gone, so the focus goes to the words that say why.
    return pressed ? (
      <p ref={focusIt} tabIndex={-1}>
        You do not follow {name} any more.
      </p>
    ) : null;
  }
  return (
    <div className="follow">
      <button
        type="button"
        className="btn"
        aria-disabled={busy || undefined}
        onClick={() => !busy && press()}
      >
        Following
        <span className="sr-only"> {name}</span>
      </button>
      <p role="status" className={problem ? "act-said" : "sr-only"}>
        {problem && <ProblemText problem={problem} back={path} />}
      </p>
    </div>
  );
}
