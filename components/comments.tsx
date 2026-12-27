import type { Viewer } from "@/lib/auth/viewer";
import { LAST_PAGE } from "@/lib/params";
import { readComments, type Comment as Row, type Post, type Thread } from "@/lib/posts/read";
import { Comment, ShowMore, type ShownComment } from "./comment";

type Props = {
  post: Post;
  viewer: Viewer | null;
  /** New comments are welcome: the post, the site and the switches allow it. */
  open: boolean;
  /** How many times "Show more comments" was pressed, plus one. */
  steps: number;
};

/** Comments with one level of replies. Everything in them is plain text. */
export async function Comments({ post, viewer, open, steps }: Props) {
  const { threads, yours, last, more } = await readComments(post, viewer?.id ?? null, steps);
  if (threads.length === 0) return <p className="text-muted">No comments yet.</p>;

  const paused = Boolean(viewer?.pausedReason);
  const shown = (row: Row): ShownComment => {
    const mine = viewer !== null && row.authorId === viewer.id;
    const hidden = row.hidden !== null;
    return {
      id: row.id,
      name: row.name,
      username: row.username,
      quote: row.quote,
      body: row.body,
      createdAt: row.createdAt,
      edited: row.edited,
      hidden,
      // Why, for the one who wrote it. Others with a look at hidden comments do without it.
      reason: mine ? row.hiddenReason : null,
      can: {
        reply: open && !paused && row.parentId === null && !hidden,
        edit: open && !paused && mine,
        remove: !paused && mine,
        hide: !paused && !mine && viewer !== null && viewer.id === post.ownerId && row.hidden !== "admin",
        report: post.seenBy === "everyone" && !paused && !mine && !hidden,
      },
    };
  };
  const list = (threads: Thread[]) => (
    <ul>
      {threads.map((thread) => (
        <li key={thread.id} className="thread">
          <Comment comment={shown(thread)} postId={post.id} userId={viewer?.id ?? null} />
          {thread.replies.length > 0 && (
            <ul className="replies" aria-label={`Replies to ${thread.name}`}>
              {thread.replies.map((reply) => (
                <li key={reply.id}>
                  <Comment comment={shown(reply)} postId={post.id} userId={viewer?.id ?? null} />
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );

  return (
    <>
      {list(threads)}
      <ShowMore
        href={`/posts/${post.id}?comments=${steps + 1}`}
        last={last!}
        more={more && steps < LAST_PAGE}
      />
      {more && steps === LAST_PAGE && (
        <p className="mt-6 text-muted">There are more comments than this page can show.</p>
      )}
      {yours.length > 0 && (
        <section aria-label="Your newest comments">
          <h3 className="mb-6 text-t4">Your newest comments</h3>
          {list(yours)}
        </section>
      )}
    </>
  );
}
