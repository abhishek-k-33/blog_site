"use client";

import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { Mero } from "./mero";
import { Message } from "./message";

type Props = {
  title: string;
  children: React.ReactNode;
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
export function AskBox({ title, children, keep, go, busyText, onGo, onClose, onNoWayBack }: Props) {
  const box = useRef<HTMLDialogElement>(null);
  const safe = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const lost = useEffectEvent(() => onNoWayBack?.());
  useEffect(() => {
    const dialog = box.current!;
    const before = document.activeElement;
    dialog.showModal();
    safe.current?.focus();
    return () => {
      dialog.close();
      const back = before instanceof HTMLElement && before.isConnected && before !== document.body;
      if (back) before.focus();
      else lost();
    };
  }, []);

  const run = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const problem = await onGo();
    setBusy(false);
    if (problem) setProblem(problem);
  };

  return (
    <dialog
      ref={box}
      className="ask-box"
      role="alertdialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-text`}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="sheet sheet-amber ask-behind" />
      <Mero pose="peek" />
      <section className="sheet ask">
        <h2 id={`${id}-title`}>{title}</h2>
        <div id={`${id}-text`}>{children}</div>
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
          <button type="button" className="btn btn-danger" aria-disabled={busy || undefined} onClick={run}>
            {busy ? busyText : go}
            {busy && <span className="dots" aria-hidden="true" />}
          </button>
        </div>
      </section>
    </dialog>
  );
}
