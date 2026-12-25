import Link from "next/link";
import { readComments, type Comment } from "@/lib/posts/read";
import { Avatar } from "./avatar";
import { ShortTime } from "./short-time";

/** Comments with one level of replies, to read. Everything in them is plain text. */
export async function Comments({ postId }: { postId: string }) {
  const { threads, cut } = await readComments(postId);
  if (threads.length === 0) return <p className="text-muted">No comments yet.</p>;
  return (
    <>
      <ul>
        {threads.map((thread) => (
          <li key={thread.id} className="thread">
            <Said comment={thread} />
            {thread.replies.length > 0 && (
              <ul className="replies" aria-label={`Replies to ${thread.name}`}>
                {thread.replies.map((reply) => (
                  <li key={reply.id}>
                    <Said comment={reply} />
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {cut && <p className="mt-6 text-muted">There are more comments. These are the first ones.</p>}
    </>
  );
}

function Said({ comment }: { comment: Comment }) {
  return (
    <div className="said">
      <Avatar name={comment.name} />
      <div className="min-w-0">
        <p className="wrap-anywhere">
          {comment.username ? (
            <Link className="font-semibold hover:underline" href={`/profile/${comment.username}`}>
              {comment.name}
            </Link>
          ) : (
            <b className="font-semibold">{comment.name}</b>
          )}{" "}
          <ShortTime value={comment.createdAt} className="text-t1 text-muted" />
        </p>
        {comment.quote && <blockquote className="said-quote">{comment.quote}</blockquote>}
        <p className="whitespace-pre-line wrap-anywhere">{comment.body}</p>
      </div>
    </div>
  );
}
