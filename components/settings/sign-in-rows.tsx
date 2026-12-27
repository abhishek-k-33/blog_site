"use client";

import Link from "next/link";
import { useId, useRef, useState } from "react";
import { changeEmail, changePassword } from "@/app/(site)/settings/actions";
import { Button } from "@/components/button";
import { Field } from "@/components/field";
import { Message } from "@/components/message";
import { Problem, useForm } from "@/components/use-form";
import { LOST_EMAIL, LOST_PASSWORD } from "@/lib/account/words";
import type { FormState } from "@/lib/auth/form-state";
import { PASSWORD_MIN } from "@/lib/auth/inputs";

type Props = {
  userId: string;
  email: string;
  hasPassword: boolean;
  /** Null when Google is not connected, "" when it is but the address is not known. */
  google: string | null;
};

/** Email, password and Google. Only people with a password can change something here. */
export function SignInRows({ userId, email, hasPassword, google }: Props) {
  return (
    <ul className="rows">
      <Row name="Email" now={email} form={hasPassword && EmailForm} user={{ userId, email }} />
      {hasPassword && (
        <Row
          name="Password"
          now="Nobody can see it, not even us."
          form={PasswordForm}
          user={{ userId, email }}
        />
      )}
      {google !== null && (
        <li>
          <div>
            <b>Google</b>
            <p>{google ? `Connected as ${google}` : "Connected"}</p>
            {!hasPassword && (
              <p className="text-t1 text-muted">
                You sign in with Google, so there is no password here, and your email comes from Google.
              </p>
            )}
          </div>
        </li>
      )}
    </ul>
  );
}

type User = { userId: string; email: string };
type FormProps = User & { onCancel: () => void };
type RowProps = {
  name: string;
  now: string;
  form: false | ((props: FormProps) => React.ReactNode);
  user: User;
};

/** One line, and the form that opens under it. */
function Row({ name, now, form: Form, user }: RowProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  return (
    <li>
      <div>
        <b>{name}</b>
        <p>{now}</p>
      </div>
      {Form && (
        <button
          ref={button}
          type="button"
          className="btn"
          aria-label={`Change ${name.toLowerCase()}`}
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          onClick={() => setOpen(!open)}
        >
          Change
        </button>
      )}
      {Form && open && (
        <div id={id} className="row-form">
          <Form
            {...user}
            onCancel={() => {
              setOpen(false);
              button.current?.focus();
            }}
          />
        </div>
      )}
    </li>
  );
}

function CurrentPassword({ name, state }: { name: string; state: FormState }) {
  return (
    <Field
      name={name}
      label="Your password now"
      type="password"
      autoComplete="current-password"
      error={state.errors?.[name]}
      aside={
        <Link className="link" href="/forgot">
          Forgot it?
        </Link>
      }
    />
  );
}

/** The news, and the buttons under a form. After it worked, the form is empty again. */
function End({
  state,
  go,
  busyText,
  onCancel,
}: {
  state: FormState;
  go: string;
  busyText: string;
  onCancel: () => void;
}) {
  return (
    <>
      <Problem state={state} />
      {state.done && <Message>{state.done}</Message>}
      <div className="pair">
        <Button strong busyText={busyText}>
          {go}
        </Button>
        <Button type="button" onClick={onCancel}>
          {state.done ? "Close" : "Cancel"}
        </Button>
      </div>
    </>
  );
}

function EmailForm({ userId, onCancel }: FormProps) {
  const { state, form } = useForm(changeEmail, LOST_EMAIL);
  return (
    <form {...form} className="lines">
      <input type="hidden" name="user" value={userId} />
      <Field
        name="newEmail"
        label="New email"
        type="email"
        autoComplete="email"
        placeholder="you@example.com"
        hint="We send a link to check it. Your address changes only after that."
        defaultValue={state.values?.newEmail}
        error={state.errors?.newEmail}
      />
      <CurrentPassword name="emailPassword" state={state} />
      <End state={state} go="Send the links" busyText="Sending" onCancel={onCancel} />
    </form>
  );
}

function PasswordForm({ userId, email, onCancel }: FormProps) {
  const { state, form } = useForm(changePassword, LOST_PASSWORD);
  return (
    <form {...form} className="lines">
      <input type="hidden" name="user" value={userId} />
      {/* Tells password managers whose password this is. */}
      <input type="email" name="who" autoComplete="username" value={email} readOnly hidden />
      <CurrentPassword name="currentPassword" state={state} />
      <Field
        name="newPassword"
        label="New password"
        type="password"
        autoComplete="new-password"
        hint={`At least ${PASSWORD_MIN} characters. You are signed out everywhere else.`}
        error={state.errors?.newPassword}
      />
      <End state={state} go="Save password" busyText="Saving" onCancel={onCancel} />
    </form>
  );
}
