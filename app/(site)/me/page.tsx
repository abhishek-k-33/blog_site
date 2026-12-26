import type { Metadata } from "next";
import { Feed } from "@/components/feed";
import { YourPage } from "@/components/your-page";
import { cursorParam } from "@/lib/params";
import { readFeed } from "@/lib/posts/read";

export const metadata: Metadata = { title: "Your page", robots: { index: false } };

export default async function MyPage({ searchParams }: PageProps<"/me">) {
  const query = await searchParams;
  const before = cursorParam(query.before);
  return (
    <YourPage current="/me" news={query.news}>
      {async (viewer) => {
        const { posts, next } = await readFeed({ ownerId: viewer.id, yours: true, after: before });
        return (
          <>
            <h2 className="sr-only">Your posts</h2>
            {posts.length === 0 && !before ? (
              <p className="text-t3">You have no posts yet.</p>
            ) : (
              <Feed posts={posts} next={next} path="/me" older={before !== null} variant="person" />
            )}
          </>
        );
      }}
    </YourPage>
  );
}
