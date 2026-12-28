import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { Feed } from "@/components/feed";
import { FollowButton, Unfollow } from "@/components/follow-button";
import { Person } from "@/components/person";
import { Tabs } from "@/components/tabs";
import { getViewer } from "@/lib/auth/viewer";
import { cursorParam, idParam, signInPath, usernameParam } from "@/lib/params";
import { shorten } from "@/lib/posts/card";
import { readFeed, readFollowCounts, readFollowing, readPerson } from "@/lib/posts/read";
import { sharedPreview } from "@/lib/preview";

const findPerson = cache(async (param: string) => {
  // The old site also had addresses with the account id in them.
  const id = idParam(param);
  if (id) {
    const person = await readPerson("id", id);
    if (person) redirect(`/profile/${person.username}`);
    notFound();
  }
  const username = usernameParam(param);
  const person = username && (await readPerson("username", username));
  if (!person) notFound();
  return person;
});

export async function generateMetadata({ params }: PageProps<"/profile/[username]">): Promise<Metadata> {
  const person = await findPerson((await params).username);
  if (person.isPrivate) {
    return { title: person.name, description: "This profile is private.", robots: { index: false } };
  }
  return sharedPreview(
    {
      title: person.name,
      description: shorten(person.bio.replace(/\s+/g, " "), 200) || `Posts by ${person.name} on miniblogs.`,
      path: `/profile/${person.username}`,
    },
    { type: "profile", username: person.username },
  );
}

export default async function ProfilePage({ params, searchParams }: PageProps<"/profile/[username]">) {
  const person = await findPerson((await params).username);
  const viewer = await getViewer();
  const own = viewer?.id === person.id;
  const path = `/profile/${person.username}`;

  // Nothing else is even asked for: not a word about whether there are posts. Only whoever
  // follows them already gets a button, to stop.
  if (person.isPrivate && !own) {
    const following = viewer !== null && (await readFollowing(viewer.id, person.id));
    return (
      <>
        <Person name={person.name}>
          {viewer && !viewer.pausedReason && (
            <Unfollow
              key={`${viewer.id} ${path}`}
              userId={viewer.id}
              personId={following ? person.id : null}
              name={person.name}
              path={path}
            />
          )}
        </Person>
        <p className="mt-12 text-t3 max-phone:mt-6">This profile is private.</p>
      </>
    );
  }

  const before = cursorParam((await searchParams).before);
  const [{ posts, next }, counts, following] = await Promise.all([
    readFeed({ ownerId: person.id, after: before }),
    readFollowCounts(person.id),
    viewer !== null && !own && readFollowing(viewer.id, person.id),
  ]);
  return (
    <>
      <Person name={person.name} username={person.username} bio={person.bio} counts={counts}>
        {viewer && !own && !viewer.pausedReason && (
          <FollowButton
            key={`${viewer.id} ${person.id}`}
            userId={viewer.id}
            personId={person.id}
            name={person.name}
            following={following}
            path={path}
          />
        )}
        {own && (
          <Link className="btn" href="/settings">
            Edit profile
          </Link>
        )}
        {!viewer && (
          <Link className="btn" href={signInPath(path)}>
            Follow<span className="sr-only"> {person.name}</span>
          </Link>
        )}
      </Person>
      {person.isPrivate && (
        <p className="mt-6 font-semibold">Your profile is private. Other people see only your name.</p>
      )}
      <div className="mt-12 mb-6 max-phone:mt-6 max-phone:mb-4">
        <Tabs label="Profile" tabs={[{ href: path, label: "Posts" }]} current={path} />
      </div>
      <h2 className="sr-only">Posts</h2>
      {posts.length === 0 && !before ? (
        <p className="text-t3">No posts yet.</p>
      ) : (
        <Feed posts={posts} next={next} path={path} older={before !== null} variant="person" />
      )}
    </>
  );
}
