"use client";

import { useRef, useState } from "react";
import { Icon } from "../icon";
import type { RichText, TextState } from "./rich-text";

type Props = {
  text: RichText | null;
  state: TextState | null;
  disabled: boolean;
  linkOpen: boolean;
  onLink: () => void;
  onPicture: () => void;
};

/** One stop for the Tab key; the arrow keys move inside. */
export function Toolbar({ text, state, disabled, linkOpen, onLink, onPicture }: Props) {
  const bar = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);

  const tools = [
    { name: "Bold", keys: "Control+B", face: "B", on: state?.bold, run: () => text?.bold() },
    { name: "Italic", keys: "Control+I", face: <i>I</i>, on: state?.italic, run: () => text?.italic() },
    { name: "Heading", face: "H", on: state?.heading, run: () => text?.heading() },
    { name: "List", face: <Icon name="list" />, on: state?.list, run: () => text?.list() },
    { name: "Quote", face: <Icon name="quote" />, on: state?.quote, run: () => text?.quote() },
    {
      name: "Link",
      keys: "Control+K",
      face: <Icon name="link" />,
      on: state?.link !== null && state !== null,
      open: linkOpen,
      run: onLink,
    },
    { name: "Picture", face: <Icon name="image" />, run: onPicture },
  ];

  const move = (event: React.KeyboardEvent) => {
    const to = {
      ArrowRight: (current + 1) % tools.length,
      ArrowLeft: (current + tools.length - 1) % tools.length,
      Home: 0,
      End: tools.length - 1,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    setCurrent(to);
    bar.current?.querySelectorAll("button")[to].focus();
  };

  return (
    <div ref={bar} className="tools" role="toolbar" aria-label="Text style" onKeyDown={move}>
      {tools.map(({ name, keys, face, on, open, run }, i) => (
        <button
          key={name}
          type="button"
          className="icon-btn tool"
          aria-label={name}
          title={keys ? `${name} (${keys.replace("Control", "Ctrl")})` : name}
          aria-keyshortcuts={keys}
          aria-pressed={"on" in tools[i] ? Boolean(on) : undefined}
          aria-expanded={open}
          aria-disabled={disabled || undefined}
          tabIndex={i === current ? 0 : -1}
          // The words stay selected, and phones keep their keyboard open.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            setCurrent(i);
            if (!disabled) run();
          }}
        >
          {face}
        </button>
      ))}
    </div>
  );
}
