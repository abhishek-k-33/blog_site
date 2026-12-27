"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Field } from "@/components/field";
import { Message } from "@/components/message";
import type { Answer, NewPhone } from "@/lib/admin/words";
import { Problem } from "./desk";
import { send } from "./send";

type Wrong = Extract<Answer, { problem: string }>;

/** The end of every form here: what went wrong, and the button. */
function Go({
  wrong,
  busy,
  busyText,
  go,
}: {
  wrong: Wrong | null;
  busy: boolean;
  busyText: string;
  go: string;
}) {
  return (
    <>
      {wrong && !wrong.field && (
        <Message tone="error">
          <Problem answer={wrong} />
        </Message>
      )}
      <div className="pair">
        <button type="submit" className="btn btn-strong" aria-disabled={busy || undefined}>
          {busy ? busyText : go}
          {busy && <span className="dots" aria-hidden="true" />}
        </button>
      </div>
    </>
  );
}

function CodeField({ wrong }: { wrong: Wrong | null }) {
  return (
    <Field
      name="code"
      label="Code from the app"
      hint="Six digits. A new one comes every 30 seconds."
      inputMode="numeric"
      autoComplete="one-time-code"
      maxLength={12}
      spellCheck={false}
      error={wrong?.field === "code" ? wrong.problem : undefined}
    />
  );
}

/** Sends one form, and puts the focus on the field that has to be changed. */
function useSending<Extra extends object = never>(
  /** "stays": the form can be used again. Else it stays busy, because the page is leaving. */
  onAnswer: (answer: Exclude<Answer | Extra, Wrong>) => "stays" | void,
) {
  const form = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<Wrong | null>(null);
  const submit = async (input: object) => {
    if (busy) return;
    setBusy(true);
    setWrong(null);
    const answer = await send<Extra>(input);
    if (!("problem" in answer)) {
      if (onAnswer(answer as Exclude<Answer | Extra, Wrong>) === "stays") setBusy(false);
      return;
    }
    setBusy(false);
    setWrong(answer as Wrong);
    if ("field" in answer && answer.field) {
      form.current?.querySelector<HTMLInputElement>(`[name="${answer.field}"]`)?.select();
    }
  };
  const value = (name: string) => String(new FormData(form.current!).get(name) ?? "");
  return { form, busy, wrong, submit, value };
}

/** A whole new page, so that nothing made before the code is used again. */
const goTo = (next: string) => location.assign(next);

/** Signing in: the second step. */
export function EnterCode({ next }: { next: string }) {
  const { form, busy, wrong, submit, value } = useSending(() => goTo(next));
  return (
    <form
      ref={form}
      className="lines"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit({ do: "code", code: value("code") });
      }}
    >
      <CodeField wrong={wrong} />
      <Go wrong={wrong} busy={busy} busyText="Checking" go="Go on" />
    </form>
  );
}

type SetUpProps = {
  /** How to prove that this is really the owner. "nothing": they came back from Google just now. */
  proof: "password" | "google" | "nothing";
  email: string;
  /** What to call the phone when nothing else is typed. */
  name: string;
  next: string;
};

/** A new phone: who are you, then the picture to scan, then the first code. */
export function SetUp({ proof, email, name, next }: SetUpProps) {
  const [phone, setPhone] = useState<NewPhone | null>(null);
  const [late, setLate] = useState(false);
  const { form, busy, wrong, submit, value } = useSending<NewPhone>((answer) => {
    if ("phone" in answer) setPhone(answer);
    // This form comes back when scanning took too long.
    return "stays";
  });

  if (phone) {
    return (
      <Scan
        phone={phone}
        next={next}
        onLate={() => {
          setLate(true);
          setPhone(null);
        }}
      />
    );
  }
  if (proof === "google") return <ToGoogle email={email} />;
  return (
    <form
      ref={form}
      className="lines"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setLate(false);
        const password = proof === "password" ? value("password") : "";
        void submit({ do: "start-phone", name: value("name"), password });
      }}
    >
      {late && (
        <Message tone="error">That took longer than five minutes, so it was cancelled. Start again.</Message>
      )}
      <Field
        name="name"
        label="Name for this phone"
        hint="So that you know later which one it is."
        defaultValue={name}
        maxLength={40}
        autoComplete="off"
        error={wrong?.field === "name" ? wrong.problem : undefined}
      />
      {proof === "password" && (
        <>
          {/* Tells password managers whose password this is. */}
          <input type="email" name="who" autoComplete="username" value={email} readOnly hidden />
          <Field
            name="password"
            label="Your password"
            type="password"
            hint="So that nobody else can add a phone at an open computer."
            autoComplete="current-password"
            error={wrong?.field === "password" ? wrong.problem : undefined}
            aside={
              <Link className="link" href="/forgot">
                Forgot it?
              </Link>
            }
          />
        </>
      )}
      <Go wrong={wrong} busy={busy} busyText="One moment" go="Next" />
    </form>
  );
}

function ToGoogle({ email }: { email: string }) {
  const { form, busy, wrong, submit } = useSending<{ url: string }>((answer) => {
    if ("url" in answer) location.assign(answer.url);
  });
  return (
    <form
      ref={form}
      className="lines"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit({ do: "google" });
      }}
    >
      <p>
        First sign in with Google again, as {email}, so that nobody else can add a phone at an open computer.
      </p>
      <Go wrong={wrong} busy={busy} busyText="Opening Google" go="Continue with Google" />
    </form>
  );
}

function Scan({ phone, next, onLate }: { phone: NewPhone; next: string; onLate: () => void }) {
  const title = useRef<HTMLHeadingElement>(null);
  const { form, busy, wrong, submit, value } = useSending(() => goTo(next));
  useEffect(() => title.current?.focus(), []);
  useEffect(() => {
    if (wrong?.startAgain) onLate();
  }, [wrong, onLate]);
  return (
    <form
      ref={form}
      className="lines"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit({ do: "finish-phone", phone: phone.phone, code: value("code") });
      }}
    >
      <h3 ref={title} tabIndex={-1} className="text-t3">
        Scan this with the app on your phone
      </h3>
      {/* eslint-disable-next-line @next/next/no-img-element -- made for this one answer, and never stored */}
      <img
        className="qr"
        src={phone.picture}
        width={220}
        height={220}
        alt="QR code for your authenticator app"
      />
      <div>
        <p>No camera? Choose &quot;enter a key&quot; in the app and type this:</p>
        <p className="secret">{phone.secret.match(/.{1,4}/g)?.join(" ")}</p>
        <p className="mt-2 text-t1 text-muted">
          Show it to nobody: whoever has it can make your codes. It is not shown again. Finish within five
          minutes.
        </p>
      </div>
      <CodeField wrong={wrong} />
      <Go wrong={wrong} busy={busy} busyText="Checking" go="Turn it on" />
    </form>
  );
}
