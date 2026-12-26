import type { FollowCounts } from "@/lib/posts/read";
import { Avatar } from "./avatar";

type Props = {
  name: string;
  username?: string;
  bio?: string;
  counts?: FollowCounts | null;
  children?: React.ReactNode;
};

/** The top of a profile. The children are the buttons at the right. */
export function Person({ name, username, bio, counts, children }: Props) {
  return (
    <header className="who">
      <Avatar name={name} />
      <div className="who-name">
        <h1>{name}</h1>
        {username && <p className="text-muted">@{username}</p>}
        {counts && (
          <p className="text-t1 text-muted">
            {counts.followers} {counts.followers === 1 ? "follower" : "followers"}, {counts.following}{" "}
            following
          </p>
        )}
      </div>
      {bio?.trim() && <p className="who-bio">{bio}</p>}
      {children && <div className="who-do">{children}</div>}
    </header>
  );
}
