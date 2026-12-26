"use client";

import { useEffect, useState } from "react";
import { createToggle, type Problem, type Toggled } from "@/lib/reactions/toggle";

/** The state of a Save or Follow button. `start` is what the server said when it made the page. */
export function useToggle(start: boolean, send: (on: boolean) => Promise<Toggled>) {
  const [state, setState] = useState<{ on: boolean; problem: Problem | null; busy: boolean }>({
    on: start,
    problem: null,
    busy: false,
  });
  /** Pressed on this page. Only then there is something to say or to move. */
  const [pressed, setPressed] = useState(false);
  const [toggle] = useState(() => createToggle({ on: start, send, onChange: setState }));
  useEffect(() => toggle.sync(start), [toggle, start]);
  const press = () => {
    setPressed(true);
    toggle.press();
  };
  return { ...state, pressed, press };
}
