"use client";

import { useId, useRef, useState } from "react";
import { Message } from "@/components/message";
import { isTitle, titleToType } from "@/lib/admin/pictures";
import type { Answer } from "@/lib/admin/words";
import { Problem, useDesk } from "./desk";

type Props = { id: string; title: string; children: React.ReactNode };

/** Only for a hidden post. The button does nothing until the exact title is typed. */
export function DeleteForever({ id, title, children }: Props) {
  const { run } = useDesk();
  const own = useId();
  const input = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Extract<Answer, { problem: string }> | null>(null);
  const ready = isTitle(typed, title);

  const remove = async () => {
    if (busy) return;
    if (!ready) {
      setProblem({ problem: "Type the title first, exactly as it is written here." });
      input.current?.focus();
      return;
    }
    setBusy(true);
    setProblem(null);
    setProblem(await run({ do: "delete-post", id, title: typed }));
    setBusy(false);
  };

  return (
    <form
      noValidate
      onSubmit={(event) => {
        // Enter in the field must not delete anything: only the button does.
        event.preventDefault();
      }}
    >
      <label className="mb-1.5 block font-semibold" htmlFor={own}>
        To delete it forever, type its title
      </label>
      <input
        ref={input}
        id={own}
        className="input"
        value={typed}
        placeholder={titleToType(title)}
        autoComplete="off"
        spellCheck={false}
        aria-describedby={`${own}-goes`}
        readOnly={busy}
        onChange={(event) => {
          setTyped(event.target.value);
          setProblem(null);
        }}
      />
      <button
        type="button"
        className="tap tap-bad"
        aria-disabled={!ready || busy || undefined}
        aria-describedby={`${own}-goes`}
        onClick={remove}
      >
        <span>{busy ? "Deleting" : "Delete forever"}</span>
        {busy && <span className="dots" aria-hidden="true" />}
      </button>
      {problem && (
        <Message tone="error">
          <Problem answer={problem} />
        </Message>
      )}
      <div id={`${own}-goes`} className="text-t1 text-muted">
        {children}
      </div>
    </form>
  );
}
