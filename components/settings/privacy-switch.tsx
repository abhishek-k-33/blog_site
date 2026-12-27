"use client";

import { useState } from "react";
import { readPrivacy, savePrivacy, type PrivacyAnswer } from "@/app/(site)/settings/actions";
import { Message } from "@/components/message";

type Props = { userId: string; isPrivate: boolean };

const NO_ANSWER =
  "We got no answer, so we do not know if this was saved. Load this page again before you rely on it.";

/** Saved as soon as it is pressed. Afterwards the tick shows what is saved, not what was wanted. */
export function PrivacySwitch({ userId, isPrivate }: Props) {
  const [saved, setSaved] = useState(isPrivate);
  /** What was pressed, while it is on its way. */
  const [wanted, setWanted] = useState<boolean | null>(null);
  const [answer, setAnswer] = useState<Omit<PrivacyAnswer, "isPrivate">>({});
  const busy = wanted !== null;

  const save = async (on: boolean) => {
    if (busy) return;
    setWanted(on);
    setAnswer({});
    // When the answer gets lost, the only way to know is to look.
    const { isPrivate: now, ...rest } = await savePrivacy(userId, on)
      .catch(() => readPrivacy(userId))
      .catch((): PrivacyAnswer => ({ isPrivate: null, problem: NO_ANSWER }));
    // Not known: rather say "public" than promise a privacy that may not be there.
    setSaved(now ?? false);
    setAnswer(rest);
    setWanted(null);
  };

  return (
    <>
      <label className="check check-text">
        <input
          type="checkbox"
          checked={wanted ?? saved}
          aria-describedby="private-text"
          onChange={(event) => void save(event.target.checked)}
        />
        <b className="font-semibold">Make my profile private</b>
      </label>
      <div id="private-text" className="check-more">
        <p>
          Other people cannot see your posts, what you wrote about yourself, or whom you follow, and nobody
          new can follow you.
        </p>
        <p>
          They still see your name, and your comments under other people&apos;s posts. The admin of this site
          can still read your published posts, but never your drafts.
        </p>
      </div>
      <div className="mt-3">
        {busy && <Message>Saving</Message>}
        {answer.problem && <Message tone="error">{answer.problem}</Message>}
        {answer.done && <Message>{answer.done}</Message>}
      </div>
    </>
  );
}
