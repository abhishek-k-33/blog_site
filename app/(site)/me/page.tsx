import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/button";
import { Feed } from "@/components/feed";
import { Person } from "@/components/person";
import { Tabs } from "@/components/tabs";
import { getViewer } from "@/lib/auth/viewer";
import { cursorParam } from "@/lib/params";
import { readFeed, readPerson } from "@/lib/posts/read";
import { signOut } from "./actions";

export const metadata: Metadata = { title: "Your page", robots: { index: false } };

/** Your own page. Drafts and Saved come in M5 and M6, "Edit profile" in M7. */
export default async function MyPage({ searchParams }: PageProps<"/me">) {
  const viewer = await getViewer();
  if (!viewer) redirect("/login?next=/me");
  const { profile } = viewer;
  const before = cursorParam((await searchParams).before);
  const [person, { posts, next }] = await Promise.all([
    readPerson("id", viewer.id),
    readFeed({ ownerId: viewer.id, withHidden: true, after: before }),
  ]);

  return (
    <>
      <Person name={person?.name ?? "Your page"} username={person?.username} bio={person?.bio}>
        {profile?.needsName && !viewer.pausedReason && (
          <Link className="btn btn-strong" href="/choose-name?next=/me">
            Choose your name
          </Link>
        )}
        <form action={signOut}>
          <Button busyText="Signing out">Sign out</Button>
        </form>
      </Person>
      {!person && (
        <p className="mt-6">We could not load your name just now. You are signed in, so try again later.</p>
      )}
      {person?.isPrivate && (
        <p className="mt-6 font-semibold">Your profile is private. Other people see only your name.</p>
      )}
      <div className="mt-12 mb-6 max-phone:mt-6 max-phone:mb-4">
        <Tabs label="Your posts" tabs={[{ href: "/me", label: "Posts" }]} current="/me" />
      </div>
      <h2 className="sr-only">Your posts</h2>
      {posts.length === 0 && !before ? (
        <p className="text-t3">You have no posts yet.</p>
      ) : (
        <Feed posts={posts} next={next} path="/me" older={before !== null} variant="person" />
      )}
    </>
  );
}
