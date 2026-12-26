"use client";

import { setSaved } from "@/app/(site)/reactions";
import { Icon } from "./icon";
import { ProblemText } from "./problem-text";
import { useToggle } from "./use-toggle";

type Props = { userId: string; postId: string; saved: boolean };

/** Save a post. The fold of its sheet turns amber (post.css looks for .act-save.on). */
export function SaveButton({ userId, postId, saved }: Props) {
  const { on, problem, busy, pressed, press } = useToggle(saved, (on) =>
    setSaved({ user: userId, id: postId, on }),
  );
  return (
    <>
      <button
        type="button"
        className={`act act-save ${on ? "on" : ""} ${on && pressed ? "fresh" : ""}`}
        onClick={press}
      >
        <Icon name="save" />
        {on ? "Saved" : "Save"}
      </button>
      <p role="status" className={problem ? "act-said" : "sr-only"}>
        {problem && <ProblemText problem={problem} back={`/posts/${postId}`} />}
        {pressed && !busy && !problem && (on ? "Saved" : "Not saved any more")}
      </p>
    </>
  );
}
