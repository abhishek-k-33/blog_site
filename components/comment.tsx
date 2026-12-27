"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { addComment, deleteComment, editComment, setCommentHidden } from "@/app/(site)/reactions";
import { signInPath } from "@/lib/params";
import { findNote } from "@/lib/reactions/notes";
import { NO_ANSWER, type Problem } from "@/lib/reactions/toggle";
import { AskBox } from "./ask-box";
import { Avatar } from "./avatar";
import { CommentForm } from "./comment-form";
import { LinkDots } from "./link-dots";
import { ProblemText } from "./problem-text";
import { Report } from "./report";
import { ShortTime } from "./short-time";

/** What a comment shows, and what this visitor can do with it. Decided on the server. */
export type ShownComment = {
  id: string;
  name: string;
  username: string | null;
  quote: string | null;
  body: string;
  createdAt: string;
  edited: boolean;
  hidden: boolean;
  /** Why the admin hid it. Only for the one who wrote it. */
  reason: string | null;
  can: { reply: boolean; edit: boolean; remove: boolean; report: boolean; hide: boolean };
};

type Props = {
  comment: ShownComment;
  postId: string;
  /** Null for visitors without an account: they see the same buttons, which lead to sign-in. */
  userId: string | null;
};

/** A comment that was just posted and cannot be seen on the page yet. It gets the focus when it comes. */
let awaited: string | null = null;

/** Goes to a comment. The browser scrolls there, and screen readers read it. */
export function goToComment(postId: string, id: string) {
  // The answer can come after somebody went to another page.
  if (window.location.pathname !== `/posts/${postId}`) return;
  const found = document.getElementById(`comment-${id}`);
  found?.focus();
  // While the page is still loading, the comment can be there but hidden, and takes no focus.
  if (!found || document.activeElement !== found) awaited = id;
}

const never = () => () => {};

function waitingForm(postId: string, userId: string | null, id: string) {
  if (!userId) return null;
  try {
    if (findNote(localStorage, userId, postId, `edit-${id}`)) return "edit";
    return findNote(localStorage, userId, postId, `reply-${id}`) ? "reply" : null;
  } catch {
    return null;
  }
}

function once<T>(look: () => T): () => T {
  let found: { value: T } | null = null;
  return () => (found ??= { value: look() }).value;
}

/**
 * Opens a form again after a reload, when there is text in it that was not posted. It looks
 * only once: later the text can be empty while somebody is still writing.
 */
function useWaitingForm(postId: string, userId: string | null, id: string) {
  const [look] = useState(() => once(() => waitingForm(postId, userId, id)));
  return useSyncExternalStore(never, look, () => null);
}

export function Comment({ comment, postId, userId }: Props) {
  const { id, name, can } = comment;
  const box = useRef<HTMLDivElement>(null);
  const replyButton = useRef<HTMLButtonElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const waiting = useWaitingForm(postId, userId, id);
  const [chosen, setChosen] = useState<"reply" | "edit" | "none" | null>(null);
  /** A form is sending. It stays open until the answer is there. */
  const [sending, setSending] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [said, setSaid] = useState("");

  const form = chosen ?? waiting;
  const editing = form === "edit" && can.edit;
  const replying = form === "reply" && can.reply;
  const path = `/posts/${postId}`;
  const back = `${path}#comment-${id}`;

  useEffect(() => {
    if (awaited !== id) return;
    awaited = null;
    box.current?.focus();
  }, [id]);

  const switchTo = (next: "reply" | "edit" | "none") => {
    if (!sending) setChosen(next);
  };

  const hide = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    setSaid("");
    const on = !comment.hidden;
    const problem = await setCommentHidden({ user: userId, id, on }).catch(() => NO_ANSWER);
    setBusy(false);
    if (problem) setProblem(problem);
    else setSaid(on ? `Hidden. Only you and ${name} can see it.` : "Everybody can see it again.");
  };

  const remove = async () => {
    const problem = await deleteComment({ user: userId, id }).catch(() => NO_ANSWER);
    if (problem) return problem.problem;
    // The box goes away together with the comment. This is only for a page that stays old.
    await new Promise((done) => setTimeout(done, 5000));
    setAsking(false);
    return null;
  };

  const whose = <span className="sr-only"> the comment by {name}</span>;
  return (
    <div ref={box} id={`comment-${id}`} tabIndex={-1} className="said">
      <Avatar name={name} />
      <div className="min-w-0">
        <p className="wrap-anywhere">
          {comment.username ? (
            <Link className="font-semibold hover:underline" href={`/profile/${comment.username}`}>
              {name}
            </Link>
          ) : (
            <b className="font-semibold">{name}</b>
          )}{" "}
          <span className="text-t1 text-muted">
            <ShortTime value={comment.createdAt} />
            {comment.edited && ", edited"}
          </span>
          {comment.hidden && <b className="said-hidden">Hidden</b>}
        </p>
        {comment.quote && <blockquote className="said-quote">{comment.quote}</blockquote>}
        {editing ? (
          <CommentForm
            userId={userId!}
            postId={postId}
            target={`edit-${id}`}
            commentId={id}
            label="Change your comment"
            start={comment.body}
            button="Save change"
            busyText="Saving"
            focus={chosen === "edit"}
            send={(id, text) => editComment({ user: userId, post: postId, id, text })}
            onBusy={setSending}
            onDone={() => {
              setChosen("none");
              box.current?.focus();
            }}
            onCancel={() => {
              setChosen("none");
              editButton.current?.focus();
            }}
          />
        ) : (
          <p className="whitespace-pre-line wrap-anywhere">{comment.body}</p>
        )}

        {comment.reason && (
          <p className="mt-1 text-t1 wrap-anywhere">
            <b className="font-semibold">Hidden by the admin.</b> Reason: {comment.reason}
          </p>
        )}

        {Object.values(can).some(Boolean) && (
          <div className="said-do">
            {can.reply &&
              (userId ? (
                <button
                  ref={replyButton}
                  type="button"
                  aria-expanded={replying}
                  aria-disabled={sending || undefined}
                  onClick={() => switchTo(replying ? "none" : "reply")}
                >
                  Reply<span className="sr-only"> to {name}</span>
                </button>
              ) : (
                <Link href={signInPath(back)} prefetch={false}>
                  Reply<span className="sr-only"> to {name}</span>
                </Link>
              ))}
            {can.edit && (
              <button
                ref={editButton}
                type="button"
                aria-expanded={editing}
                aria-disabled={sending || undefined}
                onClick={() => switchTo(editing ? "none" : "edit")}
              >
                Edit<span className="sr-only"> your comment</span>
              </button>
            )}
            {can.remove && (
              <button type="button" onClick={() => setAsking(true)}>
                Delete<span className="sr-only"> your comment</span>
              </button>
            )}
            {can.hide && (
              <button type="button" aria-disabled={busy || undefined} onClick={hide}>
                {comment.hidden ? "Show" : "Hide"}
                {whose}
              </button>
            )}
            {can.report &&
              (userId ? (
                <Report userId={userId} about="comment" id={id} name={name} path={back} />
              ) : (
                <Link href={signInPath(back)} prefetch={false}>
                  Report{whose}
                </Link>
              ))}
          </div>
        )}
        <p role="status" className={problem ? "font-semibold text-error" : "sr-only"}>
          {problem ? <ProblemText problem={problem} back={back} /> : said}
        </p>

        {replying && (
          <CommentForm
            userId={userId!}
            postId={postId}
            target={`reply-${id}`}
            label={`Reply to ${name}`}
            button="Post reply"
            busyText="Posting"
            focus={chosen === "reply"}
            send={(newId, text) => addComment({ user: userId, post: postId, id: newId, parent: id, text })}
            onBusy={setSending}
            onDone={(newId) => {
              setChosen("none");
              goToComment(postId, newId);
            }}
            onCancel={() => {
              setChosen("none");
              replyButton.current?.focus();
            }}
          />
        )}
      </div>
      {asking && (
        <AskBox
          title="Delete your comment?"
          keep="Keep it"
          go="Delete for good"
          busyText="Deleting"
          onGo={remove}
          onClose={() => setAsking(false)}
          onNoWayBack={() => document.getElementById("comments")?.focus()}
        >
          <p>This deletes your comment for good. Replies by other people stay.</p>
        </AskBox>
      )}
    </div>
  );
}

/** The form for a new comment, above the list. */
export function NewComment({ userId, postId }: { userId: string; postId: string }) {
  return (
    <CommentForm
      userId={userId}
      postId={postId}
      target="new"
      label="Add a comment"
      button="Post comment"
      busyText="Posting"
      send={(id, text) => addComment({ user: userId, post: postId, id, parent: null, text })}
      onDone={(id) => goToComment(postId, id)}
    />
  );
}

/** The next part of a long list. The focus goes to the last comment that was there before. */
export function ShowMore({ href, last, more }: { href: string; last: string; more: boolean }) {
  const from = useRef<string | null>(null);
  useEffect(() => {
    if (from.current === null || from.current === last) return;
    document.getElementById(`comment-${from.current}`)?.focus({ preventScroll: true });
    from.current = null;
  }, [last]);
  if (!more) return null;
  return (
    <div className="more">
      <Link className="btn" href={href} scroll={false} onClick={() => (from.current = last)}>
        Show more comments
        <LinkDots />
      </Link>
    </div>
  );
}
