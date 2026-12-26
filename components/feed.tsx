import Link from "next/link";
import { cursorText, type Cursor } from "@/lib/params";
import type { Card } from "@/lib/posts/read";
import { LinkDots } from "./link-dots";
import { PostCard } from "./post-card";

type Props = {
  posts: Card[];
  next: Cursor | null;
  /** The page this list is on, for example "/tags/walks". */
  path: string;
  /** Not on the first page any more. */
  older: boolean;
  variant?: "feed" | "person";
  tag?: string;
};

/** Posts on the desk, newest first, with normal links to the older and the newest ones. */
export function Feed({ posts, next, path, older, variant, tag }: Props) {
  return (
    <>
      {posts.length > 0 ? (
        <div className="desk">
          {posts.map((post, i) => (
            <PostCard key={post.id} post={post} index={i} variant={variant} tag={tag} />
          ))}
        </div>
      ) : (
        older && <p className="text-t3">There are no older posts.</p>
      )}
      {(next || older) && (
        <nav className="more" aria-label="More posts">
          {older && <MoreLink href={path}>Newest posts</MoreLink>}
          {next && (
            <MoreLink href={`${path}?before=${encodeURIComponent(cursorText(next))}`}>Older posts</MoreLink>
          )}
        </nav>
      )}
    </>
  );
}

export const MoreLink = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <Link className="btn" href={href}>
    {children}
    <LinkDots />
  </Link>
);
