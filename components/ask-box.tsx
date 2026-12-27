"use client";

import { useId, useRef, useState } from "react";
import { Mero } from "./mero";
import { Message } from "./message";
import { Modal } from "./modal";

type Props = {
  title: string;
  children: React.ReactNode;
  /** Something to fill in first, between the words and the buttons. */
  fields?: React.ReactNode;
  /** The second button deletes nothing, so it is a normal one. */
  harmless?: boolean;
  /** The safe answer: focused first, and what Escape means. */
  keep: string;
  /** The answer that cannot be taken back, and its words while it is on its way. */
  go: string;
  busyText: string;
  /** Gives back what went wrong, or null when it is done. */
  onGo: () => Promise<string | null>;
  onClose: () => void;
  /** Moves the focus when the button that opened the box is gone. Else it goes back there. */
  onNoWayBack?: () => void;
};

/** Asks before something is gone for good. It is open for as long as it is on the page. */
export function AskBox(props: Props) {
  const { title, children, fields, keep, go, harmless, busyText, onGo, onClose, onNoWayBack } = props;
  const safe = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const run = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const problem = await onGo();
    setBusy(false);
    if (problem) setProblem(problem);
  };

  return (
    <Modal
      role="alertdialog"
      labelledBy={`${id}-title`}
      describedBy={`${id}-text`}
      first={safe}
      onEscape={() => !busy && onClose()}
      onNoWayBack={onNoWayBack}
    >
      <div className="sheet sheet-amber ask-behind" />
      <Mero pose="peek" />
      <section className="sheet ask">
        <h2 id={`${id}-title`}>{title}</h2>
        <div id={`${id}-text`}>{children}</div>
        {fields && (
          <form
            className="mt-5"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void run();
            }}
          >
            {fields}
          </form>
        )}
        {problem && (
          <div className="mt-4">
            <Message tone="error">{problem}</Message>
          </div>
        )}
        <div className="pair">
          <button
            ref={safe}
            type="button"
            className="btn btn-strong"
            aria-disabled={busy || undefined}
            onClick={() => !busy && onClose()}
          >
            {keep}
          </button>
          <button
            type="button"
            className={harmless ? "btn" : "btn btn-danger"}
            aria-disabled={busy || undefined}
            onClick={run}
          >
            {busy ? busyText : go}
            {busy && <span className="dots" aria-hidden="true" />}
          </button>
        </div>
      </section>
    </Modal>
  );
}
