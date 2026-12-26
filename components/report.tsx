"use client";

import { useId, useRef, useState } from "react";
import { report } from "@/app/(site)/reactions";
import { REASONS, wordsProblem, type Reason } from "@/lib/reactions/report";
import { NO_ANSWER, type Problem } from "@/lib/reactions/toggle";
import { Message } from "./message";
import { Modal } from "./modal";
import { ProblemText } from "./problem-text";

type Props = {
  userId: string;
  about: "post" | "comment";
  /** Of the post or the comment. */
  id: string;
  /** Whose comment, for people who hear the button instead of seeing where it is. */
  name?: string;
  /** The page to come back to after signing in. */
  path: string;
  className?: string;
};

/** The quiet Report button, and the box behind it. */
export function Report({ userId, about, id, name, path, className }: Props) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={button} type="button" className={className} onClick={() => setOpen(true)}>
        Report
        <span className="sr-only"> {about === "post" ? "this post" : `the comment by ${name}`}</span>
      </button>
      {open && (
        <ReportBox
          about={about}
          path={path}
          onSend={(reason, words) => report({ user: userId, about, id, reason, words })}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

type BoxProps = Pick<Props, "about" | "path"> & {
  onSend: (reason: Reason, words: string) => ReturnType<typeof report>;
  onClose: () => void;
};

function ReportBox({ about, path, onSend, onClose }: BoxProps) {
  const id = useId();
  const first = useRef<HTMLInputElement>(null);
  const words = useRef<HTMLTextAreaElement>(null);
  const [reason, setReason] = useState<Reason>("spam");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [thanks, setThanks] = useState<string | null>(null);

  const send = async () => {
    if (busy) return;
    const text = words.current!.value;
    const wrong = wordsProblem(reason, text);
    if (wrong) {
      setProblem({ problem: wrong });
      words.current!.focus();
      return;
    }
    setBusy(true);
    setProblem(null);
    const answer = await onSend(reason, text).catch(() => NO_ANSWER);
    setBusy(false);
    if ("problem" in answer) setProblem(answer);
    else {
      setThanks(
        answer.done === "new"
          ? "Thank you. We will look at it."
          : "You reported this before. We have it, and we will look at it.",
      );
    }
  };

  return (
    <Modal
      className="report-box"
      labelledBy={`${id}-title`}
      first={first}
      onEscape={() => !busy && onClose()}
    >
      <section className="sheet ask">
        <h2 id={`${id}-title`}>{`Report this ${about}`}</h2>
        {thanks ? (
          <Thanks onClose={onClose}>{thanks}</Thanks>
        ) : (
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void send();
            }}
          >
            <fieldset>
              <legend>What is wrong with it?</legend>
              {(Object.keys(REASONS) as Reason[]).map((key) => (
                <label key={key} className="check">
                  <input
                    ref={key === "spam" ? first : undefined}
                    type="radio"
                    name={`${id}-reason`}
                    checked={reason === key}
                    onChange={() => {
                      setReason(key);
                      setProblem(null);
                    }}
                  />
                  {REASONS[key]}
                </label>
              ))}
            </fieldset>
            <label className="mt-3 mb-1.5 block font-semibold" htmlFor={`${id}-words`}>
              {reason === "other" ? "In a few words" : "In a few words (you can leave this empty)"}
            </label>
            <textarea
              ref={words}
              id={`${id}-words`}
              className="input"
              rows={3}
              required={reason === "other"}
              readOnly={busy}
              aria-invalid={Boolean(problem && !problem.signedOut && reason === "other") || undefined}
            />
            {problem && (
              <div className="mt-3">
                <Message tone="error">
                  <ProblemText problem={problem} back={path} />
                </Message>
              </div>
            )}
            <div className="pair">
              <button type="submit" className="btn btn-strong" aria-disabled={busy || undefined}>
                {busy ? "Sending" : "Send report"}
                {busy && <span className="dots" aria-hidden="true" />}
              </button>
              <button
                type="button"
                className="btn"
                aria-disabled={busy || undefined}
                onClick={() => !busy && onClose()}
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </section>
    </Modal>
  );
}

/** The Close button gets the focus, and the words belong to it, so they are read once. */
function Thanks({ children, onClose }: { children: string; onClose: () => void }) {
  const id = useId();
  return (
    <>
      <p id={id} className="text-t3">
        {children}
      </p>
      <div className="pair">
        <button type="button" className="btn btn-strong" aria-describedby={id} autoFocus onClick={onClose}>
          Close
        </button>
      </div>
    </>
  );
}
