"use client";

import { useId, useRef, useState } from "react";
import { Field } from "@/components/field";
import { Message } from "@/components/message";
import { Modal } from "@/components/modal";
import { textProblem, type Answer } from "@/lib/admin/words";
import { Problem, useDesk } from "./desk";

export type AskField = {
  name: string;
  label: string;
  hint?: string;
  max: number;
  /** Lines of the field. One line without it. */
  rows?: number;
  start?: string;
  /** May stay empty. */
  optional?: boolean;
};

export type Ask = {
  title: string;
  /** What will happen, in plain words. */
  children: React.ReactNode;
  fields?: AskField[];
  go: string;
  busyText: string;
};

type Props = {
  label: string;
  /** The rest of the name, for people who hear the button instead of seeing its row. */
  about?: string;
  /** What to send: { do: "hide-post", id: ... }. */
  action: object;
  /** Asks first. Without it the button acts at once. */
  ask?: Ask;
  /** A drawn button instead of words with a line under them. */
  drawn?: boolean;
};

/** One thing the admin can do with one row. */
export function DoButton({ label, about, action, ask, drawn }: Props) {
  const { run } = useDesk();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Extract<Answer, { problem: string }> | null>(null);

  const go = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    setProblem(await run(action));
    setBusy(false);
  };

  return (
    <>
      <button
        type="button"
        className={drawn ? "btn" : "tap"}
        aria-disabled={busy || undefined}
        onClick={ask ? () => setOpen(true) : go}
      >
        <span>
          {label}
          {about && <span className="sr-only"> {about}</span>}
        </span>
        {busy && <span className="dots" aria-hidden="true" />}
      </button>
      {problem && (
        <span role="alert" className="tap-problem">
          <Problem answer={problem} />
        </span>
      )}
      {ask && open && (
        <AskAdmin ask={ask} onGo={(values) => run({ ...action, ...values })} onClose={() => setOpen(false)} />
      )}
    </>
  );
}

type AskProps = {
  ask: Ask;
  onGo: (values: Record<string, string>) => Promise<Extract<Answer, { problem: string }> | null>;
  onClose: () => void;
};

/** The box before a change: what happens, what it needs to know, and two buttons. */
export function AskAdmin({ ask, onGo, onClose }: AskProps) {
  const id = useId();
  const first = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Extract<Answer, { problem: string }> | null>(null);
  const { title, children, fields = [], go, busyText } = ask;

  const show = (answer: Extract<Answer, { problem: string }>) => {
    setProblem(answer);
    if (answer.field) form.current?.querySelector<HTMLElement>(`[name="${answer.field}"]`)?.focus();
  };
  const submit = async () => {
    if (busy) return;
    const values: Record<string, string> = {};
    for (const { name, max, optional } of fields) {
      values[name] = String(new FormData(form.current!).get(name) ?? "");
      const wrong = textProblem(values[name], max, !optional);
      if (wrong) return show({ problem: wrong, field: name });
    }
    setBusy(true);
    setProblem(null);
    const answer = await onGo(values);
    setBusy(false);
    if (answer) show(answer);
    else onClose();
  };

  return (
    <Modal
      className="report-box"
      labelledBy={`${id}-title`}
      describedBy={`${id}-text`}
      first={first}
      onEscape={() => !busy && onClose()}
    >
      <section className="sheet ask">
        <h2 ref={first} id={`${id}-title`} tabIndex={-1}>
          {title}
        </h2>
        <div id={`${id}-text`} className="ask-text">
          {children}
        </div>
        <form
          ref={form}
          className="lines"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          {fields.map(({ name, label, hint, rows, start, optional }) => (
            <Field
              key={name}
              name={name}
              label={optional ? `${label} (you can leave this empty)` : label}
              hint={hint}
              rows={rows}
              defaultValue={start}
              autoComplete="off"
              error={problem?.field === name ? problem.problem : undefined}
            />
          ))}
          {problem && !problem.field && (
            <Message tone="error">
              <Problem answer={problem} />
            </Message>
          )}
          <div className="pair">
            <button type="submit" className="btn btn-strong" aria-disabled={busy || undefined}>
              {busy ? busyText : go}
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
      </section>
    </Modal>
  );
}
