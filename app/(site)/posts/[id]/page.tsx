import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache, Suspense } from "react";
import { Avatar } from "@/components/avatar";
import { ClapButton } from "@/components/clap-button";
import { NewComment } from "@/components/comment";
import { Comments } from "@/components/comments";
import { MayFail } from "@/components/did-not-load";
import { DeletePost } from "@/components/delete-post";
import { FollowButton } from "@/components/follow-button";
import { Icon } from "@/components/icon";
import { LinkDots } from "@/components/link-dots";
import { Bars, LoadingSheets } from "@/components/loading-sheets";
import { Message } from "@/components/message";
import { PostCard } from "@/components/post-card";
import { isOnOneLine, PostSheet } from "@/components/post-sheet";
import { Report } from "@/components/report";
import { SaveButton } from "@/components/save-button";
import { ShareButton } from "@/components/share-button";
import { ShortTime } from "@/components/short-time";
import { SignedIn } from "@/components/signed-in";
import { getViewer, requestTime, type Viewer } from "@/lib/auth/viewer";
import { idParam, pageParam, signInPath } from "@/lib/params";
import { readingMinutes } from "@/lib/posts/card";
import { hasWaitingChanges } from "@/lib/posts/own";
import { readCounts, readMore, readPost, readReactions, type Post } from "@/lib/posts/read";
import { postPreview } from "@/lib/preview";
import { siteSettings } from "@/lib/site-settings";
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
  const query = await searchParams;
  const viewer = await getViewer();
  const [counts, supabase, site, yours] = await Promise.all([
    readCounts(post.id),
    supabaseForRequest(),
    siteSettings(),
    viewer && readReactions(viewer.id, post),
  ]);
  const own = viewer !== null && viewer.id === post.ownerId;
  const paused = Boolean(viewer?.pausedReason);
  const everyone = post.seenBy === "everyone";
  const siteOpen = site.commentsOpen;
  const open = everyone && siteOpen && !post.commentsClosed;

  const waiting = own && supabase !== null && (await hasWaitingChanges(supabase, post.id));
  const url = `/posts/${post.id}`;

  return (
    <>
      {/* Another post or another account starts with new buttons and forms. Without this key,
          React keeps what somebody typed or clapped, and it would go out in the next name. */}
      <div key={`${viewer?.id ?? "nobody"} ${post.id}`} className="reading">
        {viewer && <SignedIn userId={viewer.id} page={requestTime()} />}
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
          {everyone && post.ownerId && !own && !paused && (
            <div className="mine">
              {viewer ? (
                <FollowButton
                  userId={viewer.id}
                  personId={post.ownerId}
                  name={post.author}
                  following={yours!.following}
                  path={url}
                />
              ) : (
                <Link className="btn" href={signInPath(url)}>
                  Follow<span className="sr-only"> {post.author}</span>
                </Link>
              )}
            </div>
          )}
          {own && !paused && (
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
          {own && query.news === "published" && (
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
          <li>
            {everyone && viewer && !paused ? (
              <ClapButton userId={viewer.id} postId={post.id} mine={yours!.claps} total={counts.claps} />
            ) : (
              <SignInOr viewer={viewer} back={url} link={everyone} className={yours?.claps ? "on" : ""}>
                <Icon name="clap" />
                {counts.claps} {counts.claps === 1 ? "clap" : "claps"}
              </SignInOr>
            )}
          </li>
          {post.seenBy !== "draft" && (
            <li>
              <a className="act" href="#comments">
                <Icon name="talk" />
                <span>
                  {counts.comments}
                  <span className="max-phone:sr-only"> {counts.comments === 1 ? "comment" : "comments"}</span>
                </span>
              </a>
            </li>
          )}
          {everyone && viewer && !paused ? (
            <li>
              <SaveButton userId={viewer.id} postId={post.id} saved={yours!.saved} />
            </li>
          ) : (everyone && !viewer) || yours?.saved ? (
            <li>
              <SignInOr viewer={viewer} back={url} link className={`act-save ${yours?.saved ? "on" : ""}`}>
                <Icon name="save" />
                {yours?.saved ? "Saved" : "Save"}
              </SignInOr>
            </li>
          ) : null}
          {everyone && (
            <li>
              <ShareButton title={post.title} path={url} />
            </li>
          )}
          {everyone && !own && !paused && (
            <li className="act-report">
              {viewer ? (
                <Report userId={viewer.id} about="post" id={post.id} path={url} />
              ) : (
                <Link href={signInPath(url)}>
                  Report<span className="sr-only"> this post</span>
                </Link>
              )}
            </li>
          )}
        </ul>

        {post.seenBy !== "draft" && (
          <section className="talk" aria-labelledby="comments">
            <h2 id="comments" tabIndex={-1}>
              Comments
            </h2>
            <CommentTop post={post} viewer={viewer} open={open} siteOpen={siteOpen} />
            <MayFail>
              <Suspense
                fallback={
                  <div role="status" aria-label="Loading comments">
                    <Bars />
                  </div>
                }
              >
                <Comments post={post} viewer={viewer} open={open} steps={pageParam(query.comments)} />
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

/** The same look for people who cannot use a button: a way to sign in, or only the words. */
function SignInOr({
  viewer,
  back,
  link,
  className,
  children,
}: {
  viewer: Viewer | null;
  back: string;
  link: boolean;
  className: string;
  children: React.ReactNode;
}) {
  if (viewer || !link) return <span className={`act ${className}`}>{children}</span>;
  return (
    <Link className={`act ${className}`} href={signInPath(back)}>
      {children}
    </Link>
  );
}

/** The form for a new comment, or why there is none. */
function CommentTop({
  post,
  viewer,
  open,
  siteOpen,
}: {
  post: Post;
  viewer: Viewer | null;
  open: boolean;
  siteOpen: boolean;
}) {
  if (open && viewer && !viewer.pausedReason) {
    return <NewComment userId={viewer.id} postId={post.id} />;
  }
  return (
    <p className="comment-top">
      {post.seenBy !== "everyone" ? (
        "Nobody can comment while this post is not public."
      ) : !siteOpen ? (
        "Comments are closed on the whole site right now."
      ) : post.commentsClosed ? (
        "Comments are closed for this post."
      ) : viewer ? (
        "Your account is paused, so you cannot comment."
      ) : (
        <>
          <Link className="link" href={signInPath(`/posts/${post.id}#comments`)}>
            Sign in
          </Link>{" "}
          to add a comment.
        </>
      )}
    </p>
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
