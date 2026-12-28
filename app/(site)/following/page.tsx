import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Feed } from "@/components/feed";
import { Mero } from "@/components/mero";
import { TagTabs } from "@/components/tag-tabs";
import { getViewer } from "@/lib/auth/viewer";
import { cursorParam } from "@/lib/params";
import { readFeed, readPopularTags } from "@/lib/posts/read";

export const metadata: Metadata = { title: "Following", robots: { index: false } };

/** Posts by the people you follow. The same list as on the home page. */
export default async function FollowingPage({ searchParams }: PageProps<"/following">) {
  const viewer = await getViewer();
  if (!viewer) redirect("/login?next=/following");
  const before = cursorParam((await searchParams).before);
  const [tags, { posts, next }] = await Promise.all([
    readPopularTags(),
    readFeed({ followerId: viewer.id, after: before }),
  ]);
  return (
    <>
      <h1 className="sr-only">Posts by people you follow</h1>
      <TagTabs tags={tags} following />
      {posts.length === 0 && !before ? (
        <section className="sheet sheet-amber stage">
          <div>
            <h2>Nobody here yet.</h2>
            <p>Press Follow on a post or on a person&apos;s page. Their posts then show up here.</p>
            <Link className="btn" href="/">
              Find somebody to follow
            </Link>
          </div>
          <Mero pose="curious" />
        </section>
      ) : (
        <>
          <h2 className="sr-only">Posts</h2>
          <Feed posts={posts} next={next} path="/following" older={before !== null} />
        </>
      )}
    </>
  );
}
