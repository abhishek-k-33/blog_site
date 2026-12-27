"use client";

import { useActionState, useEffect, useRef, useSyncExternalStore } from "react";
import { EMPTY, type FormState } from "@/lib/auth/form-state";
import { isRedirect } from "@/lib/is-redirect";
import { Message } from "./message";

type Action = (state: FormState, form: FormData) => Promise<FormState>;

const never = () => () => {};
/** False in the HTML from the server, true as soon as scripts run. */
const useScripts = () =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  );

/** The same action, but an answer that gets lost gives a message and not an error page. */
const withLost =
  (action: Action, lost: string): Action =>
  async (state, form) => {
    try {
      return await action(state, form);
    } catch (error) {
      if (isRedirect(error)) throw error;
      const values = [...form].filter(([name]) => !/password/i.test(name));
      return { message: lost, values: Object.fromEntries(values) as Record<string, string> };
    }
  };

/**
 * Runs a form action. After a mistake, the first field that needs fixing gets the focus.
 * `lost` is what to say when no answer comes. Without scripts the plain action is used,
 * because only that one can be sent as a normal form.
 */
export function useForm(action: Action, lost?: string) {
  const scripts = useScripts();
  const [state, run] = useActionState(scripts && lost ? withLost(action, lost) : action, EMPTY);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.errors) ref.current?.querySelector<HTMLElement>("[aria-invalid]")?.focus();
  }, [state]);
  // noValidate: our own messages say more than the browser's, and look the same everywhere.
  return { state, form: { action: run, ref, noValidate: true } };
}

export const Problem = ({ state }: { state: FormState }) =>
  state.message ? <Message tone="error">{state.message}</Message> : null;
