"use client";

import { unstable_rethrow } from "next/navigation";
import { useState } from "react";
import { signOut } from "@/app/(site)/me/actions";
import { countNotes } from "@/lib/reactions/notes";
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

type Unsaved = { texts: Copy[]; comments: number };
const NOTHING: Unsaved = { texts: [], comments: 0 };

function unsavedTexts(userId: string): Unsaved {
  try {
    return { texts: copiesOf(localStorage, userId), comments: countNotes(localStorage, userId) };
  } catch {
    return NOTHING;
  }
}

/** Asks first when there is text that is only in this browser. */
export function SignOut({ userId }: { userId: string }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [unsaved, setUnsaved] = useState(NOTHING);

  const go = async () => {
    if (busy) return;
    const found = unsavedTexts(userId);
    if (found.texts.length > 0 || found.comments > 0) {
      setUnsaved(found);
      return;
    }
    setBusy(true);
    setProblem(null);
    setProblem(await leave(userId));
    setBusy(false);
  };
  const { texts, comments } = unsaved;
  const name = texts[0]?.draft.title.trim();
  const newPost = texts.some((copy) => !copy.exists);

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
      {(texts.length > 0 || comments > 0) && (
        <AskBox
          title="Sign out without saving?"
          keep="Stay signed in"
          go="Sign out anyway"
          busyText="Signing out"
          onGo={() => leave(userId)}
          onClose={() => setUnsaved(NOTHING)}
        >
          {texts.length > 0 && (
            <p>
              {texts.length > 1
                ? `${texts.length} texts are`
                : name
                  ? `The newest text of "${name}" is`
                  : "A text without a title is"}{" "}
              only in this browser. If you sign out, {texts.length > 1 ? "they are" : "it is"} gone for good.
              To save {texts.length > 1 ? "them" : "it"}, stay signed in and open{" "}
              {newPost ? "Write" : "the post in the editor"}.
            </p>
          )}
          {comments > 0 && (
            <p className={texts.length > 0 ? "mt-3" : undefined}>
              You wrote {comments === 1 ? "a comment that is" : `${comments} comments that are`} not posted
              yet. If you sign out, {comments === 1 ? "it is" : "they are"} gone for good.
            </p>
          )}
        </AskBox>
      )}
    </>
  );
}
