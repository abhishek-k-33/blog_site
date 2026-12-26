"use client";

import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import type { Posted } from "@/app/(site)/reactions";
import { cleanComment, commentProblem, roomLeft } from "@/lib/reactions/comment";
import { answerArrived, confirmedAt } from "@/lib/reactions/confirmed";
import { findNote, noteKey, writeNote, type Target } from "@/lib/reactions/notes";
import { NO_ANSWER, type Problem } from "@/lib/reactions/toggle";
import { ProblemText } from "./problem-text";

type Props = {
  userId: string;
  postId: string;
  /** Which of the forms on the page this is. */
  target: Target;
  label: string;
  /** The text to change. */
  start?: string;
  /** The id of the comment that is changed. A new comment gets a new one. */
  commentId?: string;
  button: string;
  busyText: string;
  send: (id: string, text: string) => Promise<Posted>;
  /** It is posted. */
  onDone?: (id: string) => void;
  /** While it is sending, the form must stay. */
  onBusy?: (busy: boolean) => void;
  /** Missing: the form cannot be closed. */
  onCancel?: () => void;
  /** A press opened this form, so the person wants to write in it. */
  focus?: boolean;
};

const WAIT = 30_000;
const NO_ID = "";

/**
 * A field for a comment, a reply or a change. What is typed is also kept in this browser
 * until it is posted (lib/reactions/notes.ts), so a reload, a lost answer or an expired
 * sign-in loses nothing.
 */
export function CommentForm(props: Props) {
  const { userId, postId, target, label, start = "", commentId, button, busyText, send } = props;
  const { onDone, onBusy, onCancel, focus } = props;
  const name = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  /** The comment will have this id, however often it is sent. */
  const id = useRef(commentId ?? NO_ID);
  const [room, setRoom] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<(Problem & { wrong?: boolean }) | null>(null);

  const keep = (text: string) => {
    id.current ||= crypto.randomUUID();
    try {
      const key = noteKey(userId, postId, target, id.current);
      writeNote(localStorage, key, confirmedAt(userId), text === start ? "" : text);
    } catch {
      // Storage is blocked. Posting still works.
    }
  };

  const begin = useEffectEvent(() => {
    const input = field.current!;
    try {
      const note = findNote(localStorage, userId, postId, target);
      // Something may be typed already, before this page was ready.
      if (note && input.value === start) {
        id.current = note.id;
        input.value = note.text;
      } else if (input.value !== start) keep(input.value);
    } catch {
      // Storage is blocked.
    }
    setRoom(roomLeft(input.value));
    if (focus) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  });
  useEffect(() => begin(), []);

  const post = async () => {
    if (busy) return;
    const text = field.current!.value;
    const wrong = commentProblem(cleanComment(text));
    if (wrong) {
      setProblem({ problem: wrong, wrong: true });
      field.current!.focus();
      return;
    }
    id.current ||= crypto.randomUUID();
    const mine = id.current;
    setBusy(true);
    onBusy?.(true);
    setProblem(null);
    const sentAt = Date.now();
    const late = new Promise<Problem>((done) => setTimeout(() => done(NO_ANSWER), WAIT));
    const answer = await Promise.race([send(mine, text), late]).catch(() => NO_ANSWER);
    setBusy(false);
    onBusy?.(false);
    if ("problem" in answer) {
      setProblem({ ...answer, problem: `${answer.problem} Your text is still here.` });
      return;
    }
    answerArrived(userId, sentAt);
    if ("older" in answer) {
      // An earlier try got through after all, and the text was changed since then.
      keep("");
      id.current = crypto.randomUUID();
      keep(text);
      setProblem({
        problem:
          "This comment was posted before, with other words. You find it below. You can change it there, or post this text as one more comment.",
      });
      return;
    }
    keep("");
    if (!commentId) {
      id.current = NO_ID;
      // Null: the form went away meanwhile, for example with the whole page.
      if (field.current) field.current.value = "";
      setRoom(null);
    }
    onDone?.(mine);
  };

  const cancel = () => {
    if (busy) return;
    keep("");
    onCancel?.();
  };

  return (
    <form
      className="comment-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void post();
      }}
    >
      <label htmlFor={name}>{label}</label>
      <textarea
        ref={field}
        id={name}
        className="input"
        rows={3}
        defaultValue={start}
        placeholder={target === "new" ? "Say something kind or useful" : undefined}
        // Not "disabled": that would take the focus away.
        readOnly={busy}
        aria-invalid={room?.endsWith("shorter.") || problem?.wrong || undefined}
        aria-describedby={room ? `${name}-room` : undefined}
        onChange={(event) => {
          const text = event.target.value;
          keep(text);
          setRoom(roomLeft(text));
          setProblem(null);
        }}
      />
      {room && (
        <p id={`${name}-room`} className={room.endsWith("left") ? "comment-room" : "comment-room text-error"}>
          {room}
        </p>
      )}
      <p role="alert" className="comment-problem">
        {problem && <ProblemText problem={problem} back={`/posts/${postId}#comments`} />}
      </p>
      <div className="pair">
        {onCancel && (
          <button type="button" className="btn" aria-disabled={busy || undefined} onClick={cancel}>
            Cancel
          </button>
        )}
        <button type="submit" className="btn btn-strong" aria-disabled={busy || undefined}>
          {busy ? busyText : button}
          {busy && <span className="dots" aria-hidden="true" />}
        </button>
      </div>
    </form>
  );
}
