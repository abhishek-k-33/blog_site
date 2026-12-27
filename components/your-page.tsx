import Link from "next/link";
import { getAdmin } from "@/lib/admin/account";
import { getViewer, type Viewer } from "@/lib/auth/viewer";
import { readFollowCounts, readPerson } from "@/lib/posts/read";
import { redirect } from "next/navigation";
import { Message } from "./message";
import { Person } from "./person";
import { SignOut } from "./sign-out";
import { Tabs } from "./tabs";

const TABS = [
  { href: "/me", label: "Posts" },
  { href: "/me/drafts", label: "Drafts" },
  { href: "/me/saved", label: "Saved" },
];

type Props = {
  current: "/me" | "/me/drafts" | "/me/saved";
  /** From the address: what just happened. */
  news?: string | string[];
  children: (viewer: Viewer) => Promise<React.ReactNode>;
};

/** The top of your own page, with a tab for each list. */
export async function YourPage({ current, news, children }: Props) {
  const viewer = await getViewer();
  if (!viewer) redirect(`/login?next=${current}`);
  const { profile } = viewer;
  const [person, counts, list] = await Promise.all([
    readPerson("id", viewer.id),
    readFollowCounts(viewer.id),
    children(viewer),
  ]);

  return (
    <>
      <Person
        name={person?.name ?? "Your page"}
        username={person?.username}
        bio={person?.bio}
        counts={counts}
      >
        {profile?.needsName && !viewer.pausedReason && (
          <Link className="btn btn-strong" href="/choose-name?next=/me">
            Choose your name
          </Link>
        )}
        <Link className="btn" href="/settings">
          Edit profile
        </Link>
        {(await getAdmin()) && (
          <Link className="btn" href="/admin" prefetch={false}>
            Admin
          </Link>
        )}
        <SignOut key={viewer.id} userId={viewer.id} />
      </Person>
      {!person && (
        <p className="mt-6">We could not load your name just now. You are signed in, so try again later.</p>
      )}
      {person?.isPrivate && (
        <p className="mt-6 font-semibold">Your profile is private. Other people see only your name.</p>
      )}
      <div className="mt-12 mb-6 max-phone:mt-6 max-phone:mb-4">
        <Tabs label="Your posts" tabs={TABS} current={current} />
      </div>
      {news === "deleted" && (
        <div className="mb-6">
          <Message>{current === "/me" ? "The post is deleted." : "The draft is deleted."}</Message>
        </div>
      )}
      {list}
    </>
  );
}
