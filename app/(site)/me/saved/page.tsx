import type { Metadata } from "next";
import Link from "next/link";
import { Feed } from "@/components/feed";
import { Mero } from "@/components/mero";
import { YourPage } from "@/components/your-page";
import { cursorParam } from "@/lib/params";
import { readSaved } from "@/lib/posts/read";

export const metadata: Metadata = { title: "Your saved posts", robots: { index: false } };

export default async function SavedPage({ searchParams }: PageProps<"/me/saved">) {
  const before = cursorParam((await searchParams).before);
  return (
    <YourPage current="/me/saved">
      {async (viewer) => {
        const { posts, next } = await readSaved(viewer.id, before);
        if (posts.length === 0 && !before) return <NothingSaved />;
        return (
          <>
            <h2 className="sr-only">Your saved posts</h2>
            <Feed posts={posts} next={next} path="/me/saved" older={before !== null} />
          </>
        );
      }}
    </YourPage>
  );
}

const NothingSaved = () => (
  <section className="sheet sheet-amber stage">
    <div>
      <h2>Nothing saved.</h2>
      <p>Press Save beside a post, and you find it here again. Only you can see this list.</p>
      <Link className="btn" href="/">
        Find something to read
      </Link>
    </div>
    <Mero pose="curious" />
  </section>
);
