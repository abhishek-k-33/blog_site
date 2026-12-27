import type { Metadata } from "next";
import { DidNotLoad } from "@/components/did-not-load";
import { Feed } from "@/components/feed";
import { Mero } from "@/components/mero";
import { Message } from "@/components/message";
import { TagTabs } from "@/components/tag-tabs";
import { linkProblemText } from "@/lib/auth/errors";
import { getViewer } from "@/lib/auth/viewer";
import { supabaseConfig } from "@/lib/config";
import { cursorParam } from "@/lib/params";
import { readFeed, readPopularTags } from "@/lib/posts/read";

export async function generateMetadata({ searchParams }: PageProps<"/">): Promise<Metadata> {
  // Older pages change with every new post, so search engines should follow them but not list them.
  const older = cursorParam((await searchParams).before);
  return older ? { title: "Older posts", robots: { index: false } } : { alternates: { canonical: "/" } };
}

/** What just happened, from the address. */
const NEWS: Record<string, string> = {
  password: "Your new password is saved. You are signed out everywhere else.",
  "account-deleted": "Your account is deleted. Thank you for writing here.",
  "account-deleted-pictures":
    "Your account and your texts are deleted, but some of your picture files could not be removed. It is noted in the site's log, so they can be removed by hand.",
};

/** Home: the greeting for visitors, then all posts, newest first. */
export default async function HomePage({ searchParams }: PageProps<"/">) {
  const [viewer, query] = [await getViewer(), await searchParams];
  const problem = linkProblemText(query.problem);
  const news = typeof query.news === "string" && Object.hasOwn(NEWS, query.news) ? NEWS[query.news] : null;
  const before = cursorParam(query.before);

  return (
    <>
      {viewer || before ? (
        <h1 className="sr-only">miniblogs</h1>
      ) : (
        <section className="sheet sheet-amber hello">
          <div>
            <h1>
              Write one line.
              <br />
              Or a whole page.
            </h1>
            <p>Short is fine. Anyone can read it.</p>
          </div>
          <Mero pose="sit" />
        </section>
      )}
      {(problem || news) && (
        <div className="mt-8">
          {problem ? <Message tone="error">{problem}</Message> : <Message>{news}</Message>}
        </div>
      )}
      <h2 className="sr-only">Posts</h2>
      {supabaseConfig() ? (
        <Posts before={before} />
      ) : (
        <div className="mt-12">
          <DidNotLoad />
        </div>
      )}
    </>
  );
}

async function Posts({ before }: { before: ReturnType<typeof cursorParam> }) {
  const [tags, { posts, next }] = await Promise.all([readPopularTags(), readFeed({ after: before })]);
  return (
    <>
      <TagTabs tags={tags} />
      {posts.length === 0 && !before ? (
        <div className="desk">
          <section className="sheet note">
            <h3>Nothing here yet</h3>
            <p className="big">The desk is empty. The first post will be here.</p>
          </section>
        </div>
      ) : (
        <Feed posts={posts} next={next} path="/" older={before !== null} />
      )}
    </>
  );
}
