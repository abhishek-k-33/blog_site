"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef } from "react";
import { Button } from "@/components/button";
import { Field } from "@/components/field";
import { Message } from "@/components/message";
import { EMPTY, type FormState } from "@/lib/auth/form-state";
import { PASSWORD_MIN } from "@/lib/auth/inputs";
import { chooseName, forgotPassword, sendAgain, setNewPassword, signIn, signUp } from "./actions";

type Action = (state: FormState, form: FormData) => Promise<FormState>;

/** Runs a form action. After a mistake, the first field that needs fixing gets the focus. */
function useForm(action: Action) {
  const [state, run] = useActionState(action, EMPTY);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.errors) ref.current?.querySelector<HTMLElement>("[aria-invalid]")?.focus();
  }, [state]);
  // noValidate: our own messages say more than the browser's, and look the same everywhere.
  return { state, form: { action: run, ref, noValidate: true } };
}

const Problem = ({ state }: { state: FormState }) =>
  state.message ? <Message tone="error">{state.message}</Message> : null;

function EmailField({ state }: { state: FormState }) {
  return (
    <Field
      name="email"
      label="Email"
      type="email"
      autoComplete="email"
      placeholder="you@example.com"
      defaultValue={state.values?.email}
      error={state.errors?.email}
    />
  );
}

export function SignInForm({ next }: { next: string }) {
  const { state, form } = useForm(signIn);
  return (
    <form {...form}>
      <input type="hidden" name="next" value={next} />
      <EmailField state={state} />
      <Field
        name="password"
        label="Password"
        type="password"
        autoComplete="current-password"
        error={state.errors?.password}
        aside={
          <Link className="link" href="/forgot">
            Forgot it?
          </Link>
        }
      />
      <Problem state={state} />
      {state.unconfirmed && (
        <Message tone="error">
          Your email address is not confirmed yet.{" "}
          <Link className="link text-text" href="/check-email">
            Get the link again
          </Link>
        </Message>
      )}
      <Button strong busyText="Signing in">
        Sign in
      </Button>
    </form>
  );
}

export function SignUpForm({ next }: { next: string }) {
  const { state, form } = useForm(signUp);
  return (
    <form {...form}>
      <input type="hidden" name="next" value={next} />
      <EmailField state={state} />
      <Field
        name="password"
        label="Password"
        type="password"
        autoComplete="new-password"
        hint={state.errors?.password ? undefined : `At least ${PASSWORD_MIN} characters.`}
        error={state.errors?.password}
      />
      <Problem state={state} />
      <Button strong busyText="Making it">
        Make my account
      </Button>
    </form>
  );
}

export function ForgotForm() {
  const { state, form } = useForm(forgotPassword);
  return (
    <form {...form}>
      <EmailField state={state} />
      <Problem state={state} />
      <Button strong busyText="Sending">
        Send me a link
      </Button>
    </form>
  );
}

export function SendAgainForm() {
  const { state, form } = useForm(sendAgain);
  return (
    <form {...form}>
      <Problem state={state} />
      {state.done && <Message>{state.done}</Message>}
      <Button busyText="Sending">Send it again</Button>
    </form>
  );
}

export function NewPasswordForm() {
  const { state, form } = useForm(setNewPassword);
  return (
    <form {...form}>
      <Field
        name="password"
        label="New password"
        type="password"
        autoComplete="new-password"
        hint={state.errors?.password ? undefined : `At least ${PASSWORD_MIN} characters.`}
        error={state.errors?.password}
      />
      <Problem state={state} />
      <Button strong busyText="Saving">
        Save password
      </Button>
    </form>
  );
}

export function NameForm({ next }: { next: string }) {
  const { state, form } = useForm(chooseName);
  return (
    <form {...form}>
      <input type="hidden" name="next" value={next} />
      <Field
        name="username"
        label="Username"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        placeholder="papermoth"
        hint="3 to 30 letters, numbers or _. No spaces. Nobody else can have the same one."
        defaultValue={state.values?.username}
        error={state.errors?.username}
      />
      <Field
        name="displayName"
        label="Name on your posts"
        autoComplete="off"
        placeholder="Paper Moth"
        hint="Up to 60 characters. It does not have to be your real name."
        defaultValue={state.values?.displayName}
        error={state.errors?.displayName}
      />
      <Problem state={state} />
      <Button strong busyText="Saving">
        Save name
      </Button>
    </form>
  );
}
