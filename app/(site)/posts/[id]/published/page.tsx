import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CopyLink, FocusedHeading } from "@/components/published";
import { Mero } from "@/components/mero";
import { getViewer } from "@/lib/auth/viewer";
import { idParam } from "@/lib/params";
import { shorten } from "@/lib/posts/card";
import { readPost } from "@/lib/posts/read";

export const metadata: Metadata = { title: "Published", robots: { index: false, follow: false } };

/** Where a new post's author lands. Everybody else gets "page not found". */
export default async function PublishedPage({ params }: PageProps<"/posts/[id]/published">) {
  const id = idParam((await params).id);
  const viewer = await getViewer();
  const post = viewer && id && (await readPost(id));
  if (!post || post.ownerId !== viewer.id || post.seenBy === "draft") notFound();
  const path = `/posts/${post.id}`;

  return (
    <section className="sheet sheet-amber stage stage-out">
      <FlyingBird />
      <div>
        <FocusedHeading>It&apos;s out.</FocusedHeading>
        <p>
          &quot;{shorten(post.title, 80)}&quot; is live.{" "}
          {post.seenBy === "private"
            ? "Your profile is private, so only you can read it."
            : post.seenBy === "hidden"
              ? "It is hidden right now, so only you can read it."
              : "Anyone can read it now."}
        </p>
        <div className="pair">
          <Link className="btn" href={path}>
            See your post
          </Link>
          <CopyLink path={path} />
        </div>
      </div>
      <Mero pose="tada" />
    </section>
  );
}

const FlyingBird = () => (
  <svg className="fly" viewBox="0 0 190 120" aria-hidden="true">
    <path className="fly-trail" d="M6 112Q62 112 88 80" />
    <g transform="translate(132 56) rotate(-14) scale(.52) translate(-976 -140)">
      <path className="fly-wing" d="M960 158Q936 110 944 76Q986 112 1008 160Z" />
      <path d="M872 128Q910 172 938 196Q984 206 1024 184L1052 134 1078 146 1050 128Q1034 128 1028 142L1004 172Q960 158 938 170Q904 152 872 128Z" />
      <path d="M938 176Q962 116 1010 72Q1016 130 1000 180Q966 190 938 176Z" />
    </g>
  </svg>
);
