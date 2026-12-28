"use client";

import type { SaveState } from "@/lib/writing/autosave";
import type { Copy } from "@/lib/writing/copies";
import type { Draft } from "@/lib/writing/draft";

/** Things the person has to know or decide. They stand above the toolbar and stay on the screen. */

type Box = { title: string; children: React.ReactNode; buttons?: React.ReactNode; urgent?: boolean };

const Notice = ({ title, children, buttons, urgent }: Box) => (
  <section className="sheet studio-notice" role={urgent ? "alert" : undefined} aria-label={title}>
    <h2>{title}</h2>
    <div>{children}</div>
    {buttons && <div className="pair">{buttons}</div>}
  </section>
);

type ButtonProps = { onClick: () => void; children: React.ReactNode };
const Do = ({ onClick, children }: ButtonProps) => (
  <button type="button" className="btn" onClick={onClick}>
    {children}
  </button>
);

type LossyProps = { id: string; published: boolean; onEdit: () => void };

export const LossyNotice = ({ id, published, onEdit }: LossyProps) => (
  <Notice
    title="Some parts of this post cannot be edited"
    buttons={
      <>
        <Do onClick={onEdit}>Edit anyway</Do>
        <a className="btn" href={`/posts/${id}`}>
          Leave it as it is
        </a>
      </>
    }
  >
    It was made with an older editor. If you change it here, those parts get simpler or go away.
    {published && " Readers see the old one until you publish."}
  </Notice>
);

type ProblemProps = {
  problem: NonNullable<SaveState["problem"]>;
  onKeepMine: () => void;
  onLoadNewer: () => void;
  onCopy: (draft: Draft | null) => void;
  onRetry: () => void;
  onStartOver: () => void;
};

export function ProblemNotice(props: ProblemProps) {
  const { problem, onKeepMine, onLoadNewer, onCopy, onRetry, onStartOver } = props;
  const copyMine = <Do onClick={() => onCopy(null)}>Copy my text</Do>;
  switch (problem.status) {
    case "newer":
      return (
        <Notice
          urgent
          title="This post was changed somewhere else"
          buttons={
            <>
              <Do onClick={onKeepMine}>Keep mine</Do>
              <Do onClick={onLoadNewer}>Load the newer one</Do>
              <Do onClick={() => onCopy(problem.draft)}>Copy the newer text</Do>
            </>
          }
        >
          Maybe in another tab, or on your phone. We stopped saving, so nothing is lost. Which text do you
          want to keep?
        </Notice>
      );
    case "gone":
      return (
        <Notice
          urgent
          title="This post was deleted somewhere else"
          buttons={
            <>
              <Do onClick={onStartOver}>Save it as a new draft</Do>
              {copyMine}
            </>
          }
        >
          Your text is still here, but it is not saved.
        </Notice>
      );
    case "signed-out":
    case "other-person":
      return (
        <Notice
          urgent
          title={problem.status === "signed-out" ? "You are signed out" : "Somebody else signed in"}
          buttons={
            <>
              <a className="btn" href="/login?next=/me" target="_blank" rel="noopener">
                Sign in
                <span className="sr-only"> (opens a new tab)</span>
              </a>
              <Do onClick={onRetry}>Try again</Do>
              {copyMine}
            </>
          }
        >
          {problem.status === "signed-out"
            ? "Your text is still here, but the last part is not saved. Sign in in a new tab, then come back to this one."
            : "This browser is signed in with another account now, so we did not save your text there. Sign in with your own account again, then come back to this tab."}
        </Notice>
      );
    case "paused":
      return (
        <Notice urgent title="Your account is paused" buttons={copyMine}>
          Your text is still here, but we cannot save it. Reason: {problem.reason}
        </Notice>
      );
    case "refused":
      return (
        <Notice urgent title="Not saved">
          {problem.message}
        </Notice>
      );
  }
}

const clock = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

type FoundProps = { copy: Copy; words: string; older: boolean; onUse: () => void; onDrop: () => void };

export const FoundNotice = ({ copy, words, older, onUse, onDrop }: FoundProps) => (
  <Notice
    title="We found text that was not saved"
    buttons={
      <>
        <Do onClick={onUse}>Use it</Do>
        <Do onClick={onDrop}>Throw it away</Do>
      </>
    }
  >
    From {clock.format(copy.at)}: {words ? `"${words}"` : "a post without words."}
    {older && " The post was saved again after that."}
  </Notice>
);
