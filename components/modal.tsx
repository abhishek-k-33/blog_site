"use client";

import { useEffect, useEffectEvent, useRef, type RefObject } from "react";

type Props = {
  role?: "alertdialog";
  className?: string;
  labelledBy: string;
  describedBy?: string;
  /** Gets the focus when the box opens. */
  first: RefObject<HTMLElement | null>;
  onEscape: () => void;
  /** Moves the focus when the button that opened the box is gone. Else it goes back there. */
  onNoWayBack?: () => void;
  children: React.ReactNode;
};

/** A box over the page. It is open for as long as it is on the page. */
export function Modal(props: Props) {
  const { role, className = "", labelledBy, describedBy, first, onEscape, onNoWayBack, children } = props;
  const box = useRef<HTMLDialogElement>(null);
  const lost = useEffectEvent(() => onNoWayBack?.());
  useEffect(() => {
    const dialog = box.current!;
    const before = document.activeElement;
    dialog.showModal();
    first.current?.focus();
    // A long box starts at its first words, also when the button is far below.
    dialog.scrollTop = 0;
    return () => {
      dialog.close();
      const back = before instanceof HTMLElement && before.isConnected && before !== document.body;
      if (back) before.focus();
      else lost();
    };
  }, [first]);

  return (
    <dialog
      ref={box}
      className={`ask-box ${className}`}
      role={role}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      onCancel={(event) => {
        event.preventDefault();
        onEscape();
      }}
      onClose={(event) => {
        // Not every browser lets a page say no to a second Escape: Chrome closes the box
        // anyway. Open it again, and let whoever made it decide.
        const dialog = event.currentTarget;
        if (dialog.open || !dialog.isConnected) return;
        dialog.showModal();
        first.current?.focus();
        onEscape();
      }}
    >
      {children}
    </dialog>
  );
}
