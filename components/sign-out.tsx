"use client";

import { unstable_rethrow } from "next/navigation";
import { useState } from "react";
import { signOut } from "@/app/(site)/me/actions";
import { copiesOf, forgetAccount, type Copy } from "@/lib/writing/copies";
import { AskBox } from "./ask-box";
import { Message } from "./message";

/** The action ends with a redirect, which arrives here as an error that Next.js knows. */
function isRedirect(error: unknown) {
  try {
    unstable_rethrow(error);
    return false;
  } catch {
    return true;
  }
}

/** Null when it worked. Only then the safety copies of this account leave the browser. */
async function leave(userId: string): Promise<string | null> {
  try {
    await signOut();
  } catch (error) {
    if (!isRedirect(error)) return "We could not sign you out. Try again in a minute.";
  }
  try {
    forgetAccount(localStorage, userId);
  } catch {
    // Storage is blocked, so there are no copies.
  }
  // Still busy until the next page is there.
  return new Promise<null>(() => {});
}

function unsavedTexts(userId: string): Copy[] {
  try {
    return copiesOf(localStorage, userId);
  } catch {
    return [];
  }
}

/** Asks first when there is text that is only in this browser. */
export function SignOut({ userId }: { userId: string }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [unsaved, setUnsaved] = useState<Copy[]>([]);

  const go = async () => {
    if (busy) return;
    const texts = unsavedTexts(userId);
    if (texts.length > 0) {
      setUnsaved(texts);
      return;
    }
    setBusy(true);
    setProblem(null);
    setProblem(await leave(userId));
    setBusy(false);
  };
  const name = unsaved[0]?.draft.title.trim();
  const newPost = unsaved.some((copy) => !copy.exists);

  return (
    <>
      {/* Without JavaScript the form still works, and then there are no copies either. */}
      <form
        action={signOut}
        onSubmit={(event) => {
          event.preventDefault();
          void go();
        }}
      >
        <button type="submit" className="btn" aria-disabled={busy || undefined}>
          {busy ? "Signing out" : "Sign out"}
          {busy && <span className="dots" aria-hidden="true" />}
        </button>
      </form>
      {problem && <Message tone="error">{problem}</Message>}
      {unsaved.length > 0 && (
        <AskBox
          title="Sign out without saving?"
          keep="Stay signed in"
          go="Sign out anyway"
          busyText="Signing out"
          onGo={() => leave(userId)}
          onClose={() => setUnsaved([])}
        >
          <p>
            {unsaved.length > 1
              ? `${unsaved.length} texts are`
              : name
                ? `The newest text of "${name}" is`
                : "A text without a title is"}{" "}
            only in this browser. If you sign out, {unsaved.length > 1 ? "they are" : "it is"} gone for good.
            To save {unsaved.length > 1 ? "them" : "it"}, stay signed in and open{" "}
            {newPost ? "Write" : "the post in the editor"}.
          </p>
        </AskBox>
      )}
    </>
  );
}
