import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache, Suspense } from "react";
import { Avatar } from "@/components/avatar";
import { Comments } from "@/components/comments";
import { MayFail } from "@/components/did-not-load";
import { DeletePost } from "@/components/delete-post";
import { Icon } from "@/components/icon";
import { LinkDots } from "@/components/link-dots";
import { Bars, LoadingSheets } from "@/components/loading-sheets";
import { Message } from "@/components/message";
import { PostCard } from "@/components/post-card";
import { isOnOneLine, PostSheet } from "@/components/post-sheet";
import { ShareButton } from "@/components/share-button";
import { ShortTime } from "@/components/short-time";
import { getViewer } from "@/lib/auth/viewer";
import { idParam } from "@/lib/params";
import { readingMinutes } from "@/lib/posts/card";
import { hasWaitingChanges } from "@/lib/posts/own";
import { readCounts, readMore, readPost, type Post } from "@/lib/posts/read";
import { postPreview } from "@/lib/preview";
import { supabaseForRequest } from "@/lib/supabase/client";

/** The same "not found" for a wrong address, a missing post and one this visitor may not see. */
const findPost = cache(async (param: string): Promise<Post> => {
  const id = idParam(param);
  const post = id && (await readPost(id));
  if (!post) notFound();
  // The database already keeps drafts to their owner. This is a second look.
  if (post.seenBy === "draft" && (await getViewer())?.id !== post.ownerId) notFound();
  return post;
});

export async function generateMetadata({ params }: PageProps<"/posts/[id]">): Promise<Metadata> {
  return postPreview(await findPost((await params).id));
}

export default async function PostPage({ params, searchParams }: PageProps<"/posts/[id]">) {
  const post = await findPost((await params).id);
  const { news } = await searchParams;
  const [viewer, counts, supabase] = await Promise.all([
    getViewer(),
    readCounts(post.id),
    supabaseForRequest(),
  ]);
  const own = viewer !== null && viewer.id === post.ownerId;

  const waiting = own && supabase !== null && (await hasWaitingChanges(supabase, post.id));
  const url = `/posts/${post.id}`;

  return (
    <>
      <div className="reading">
        <div className="by">
          <Avatar name={post.author} />
          {post.username ? (
            <Link className="by-name" href={`/profile/${post.username}`}>
              {post.author}
            </Link>
          ) : (
            <span className="by-name">{post.author}</span>
          )}
          <span className="by-when">
            <ShortTime value={post.publishedAt} />
            {!isOnOneLine(post) && `, ${readingMinutes(post.wordCount, post.textLength)} min`}
          </span>
          {own && !viewer?.pausedReason && (
            <div className="mine">
              <Link className="btn" href={`/edit/${post.id}`}>
                Edit
                <LinkDots />
              </Link>
              <DeletePost
                userId={viewer!.id}
                id={post.id}
                title={post.title}
                draft={post.seenBy === "draft"}
                comments={counts.comments}
              />
            </div>
          )}
        </div>

        <div className="min-w-0">
          {own && news === "published" && (
            <div className="mb-6">
              <Message>Your changes are public now.</Message>
            </div>
          )}
          <OnlySome post={post} own={own} />
          {waiting && (
            <section className="sheet notice" aria-label="Waiting changes">
              <p className="font-semibold">You have changes that are not public yet.</p>
              <p className="mt-1">Readers see the post below. Use Edit to go on, or to publish.</p>
            </section>
          )}
          <PostSheet post={post} />
        </div>

        <ul className="acts">
          <li className="act">
            <Icon name="clap" />
            {counts.claps} {counts.claps === 1 ? "clap" : "claps"}
          </li>
          <li className="act">
            <Icon name="talk" />
            {counts.comments} {counts.comments === 1 ? "comment" : "comments"}
          </li>
          {post.seenBy === "everyone" && (
            <li>
              <ShareButton title={post.title} path={url} />
            </li>
          )}
        </ul>

        {post.seenBy !== "draft" && (
          <section className="talk" aria-labelledby="comments">
            <h2 id="comments">Comments</h2>
            <MayFail>
              <Suspense
                fallback={
                  <div role="status" aria-label="Loading comments">
                    <Bars />
                  </div>
                }
              >
                <Comments postId={post.id} />
              </Suspense>
            </MayFail>
          </section>
        )}
      </div>

      <MayFail>
        <Suspense
          fallback={
            <section className="next">
              <h2>More to read</h2>
              <LoadingSheets count={3} />
            </section>
          }
        >
          <More post={post} />
        </Suspense>
      </MayFail>
    </>
  );
}

/** Says why this post is not public, to the few who can open it. */
function OnlySome({ post, own }: { post: Post; own: boolean }) {
  if (post.seenBy === "everyone") return null;
  const who = own ? "Only you can see this." : "Only the author and you can see this.";
  const why = {
    draft: "Draft.",
    hidden: "Hidden.",
    private: own ? "Your profile is private." : "Private profile.",
  };
  return (
    <section className="sheet notice" aria-label="Who can see this post">
      <p className="font-semibold">
        {why[post.seenBy]} {who}
      </p>
      {post.seenBy === "hidden" && post.hiddenReason && (
        <p className="mt-1 wrap-anywhere">Reason: {post.hiddenReason}</p>
      )}
    </section>
  );
}

async function More({ post }: { post: Post }) {
  const posts = await readMore(post);
  if (posts.length === 0) return null;
  return (
    <section className="next">
      <h2>More to read</h2>
      <div className="desk">
        {posts.map((other, i) => (
          <PostCard key={other.id} post={other} index={i} variant="more" />
        ))}
      </div>
    </section>
  );
}
