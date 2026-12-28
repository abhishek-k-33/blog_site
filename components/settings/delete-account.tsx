"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import {
  askToDelete,
  deleteAccount,
  proveWithGoogle,
  type DeletionFacts,
} from "@/app/(site)/settings/actions";
import { AskBox } from "@/components/ask-box";
import { Field } from "@/components/field";
import { Message } from "@/components/message";
import { isRedirect } from "@/lib/is-redirect";
import { signInPath } from "@/lib/params";
import { forgetAccount } from "@/lib/writing/copies";

type Props = {
  userId: string;
  /** Just back from Google: the box is open again. It still deletes nothing by itself. */
  start: DeletionFacts | { problem: string } | null;
};

const NO_ANSWER = "We got no answer. Load this page again, then try once more.";
const waitForNextPage = () => new Promise<null>(() => {});

/**
 * Nobody is signed in any more, for example because the login was ended on another device. When
 * this very answer clears the cookie, Next.js loads the page again and that leads to the sign-in
 * page. An earlier answer can have cleared it already, and then only this does.
 */
const toSignIn = () => {
  location.assign(signInPath("/settings"));
  return waitForNextPage();
};

/** The button, and the box that says what goes and asks who you are. */
export function DeleteAccount({ userId, start }: Props) {
  const [facts, setFacts] = useState(start && "goes" in start ? start : null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(start && "problem" in start ? start.problem : null);
  const [wrong, setWrong] = useState(false);
  const field = useRef<HTMLDivElement>(null);
  const input = () => field.current?.querySelector("input");

  const open = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const answer = await askToDelete(userId).catch(() => ({ problem: NO_ANSWER, signedOut: undefined }));
    if ("signedOut" in answer && answer.signedOut) return void (await toSignIn());
    setBusy(false);
    if ("problem" in answer) setProblem(answer.problem);
    else setFacts(answer);
  };

  const toGoogle = async () => {
    const answer = await proveWithGoogle(userId).catch(() => ({ problem: NO_ANSWER, signedOut: undefined }));
    if ("signedOut" in answer && answer.signedOut) return toSignIn();
    if ("problem" in answer) return answer.problem;
    location.assign(answer.url);
    return waitForNextPage();
  };

  const remove = async () => {
    setWrong(false);
    try {
      const answer = await deleteAccount({ user: userId, password: input()?.value });
      if (answer.signedOut) return toSignIn();
      if (answer.wrongPassword) {
        setWrong(true);
        input()?.focus();
      }
      if (answer.needsGoogle && facts) setFacts({ ...facts, proof: "google" });
      return answer.problem;
    } catch (error) {
      if (!isRedirect(error)) return NO_ANSWER;
    }
    try {
      forgetAccount(localStorage, userId);
    } catch {
      // Storage is blocked, so there is nothing of this account in it.
    }
    return waitForNextPage();
  };

  const google = facts?.proof === "google";
  return (
    <>
      <button type="button" className="btn btn-danger" aria-disabled={busy || undefined} onClick={open}>
        {busy ? "One moment" : "Delete my account"}
        {busy && <span className="dots" aria-hidden="true" />}
      </button>
      {problem && (
        <div className="mt-3">
          <Message tone="error">{problem}</Message>
        </div>
      )}
      {facts && (
        <AskBox
          title="Delete your account?"
          keep="Keep my account"
          go={google ? "Continue with Google" : "Delete for good"}
          harmless={google}
          busyText={google ? "Opening Google" : "Deleting"}
          onGo={google ? toGoogle : remove}
          onClose={() => {
            setFacts(null);
            setWrong(false);
          }}
          fields={
            facts.proof === "password" && (
              <div ref={field}>
                <Field
                  name="deletePassword"
                  label="Your password"
                  type="password"
                  autoComplete="current-password"
                  aria-required
                  aria-invalid={wrong || undefined}
                  aside={
                    <Link className="link" href="/forgot">
                      Forgot it?
                    </Link>
                  }
                />
              </div>
            )
          }
        >
          <p>
            This deletes your login and your profile for good
            {facts.goes.length > 0 ? ", and with them:" : "."}
          </p>
          {facts.goes.length > 0 && (
            <ul className="goes">
              {facts.goes.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
          {facts.stays.map((line) => (
            <p key={line} className="mt-3">
              {line}
            </p>
          ))}
          <p className="mt-3">You cannot get it back.</p>
          {google && (
            <p className="mt-3">
              First sign in with Google again{facts.google && `, as ${facts.google}`}. That does not delete
              anything yet.
            </p>
          )}
          {facts.proof === "nothing" && (
            <p className="mt-3">You just signed in with Google, so this button is the last step.</p>
          )}
        </AskBox>
      )}
    </>
  );
}
