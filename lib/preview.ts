import "server-only";
import type { Metadata } from "next";
import type { Post } from "./posts/read";
import { shorten } from "./posts/card";

/** What other sites and apps show when somebody shares a link. */

const SITE_PICTURE = {
  url: "/opengraph-image",
  width: 1200,
  height: 630,
  alt: "miniblogs, with Mero the cat",
};

type Shared = { title: string; description: string; path: string };

/** For public pages with the site's own picture. */
export function sharedPreview({ title, description, path }: Shared, more?: Metadata["openGraph"]): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { siteName: "miniblogs", title, description, url: path, images: [SITE_PICTURE], ...more },
    twitter: { card: "summary_large_image" },
  };
}

/**
 * For a post. Only a post that everyone can see gets a preview. The author of any other
 * post sees its title in the browser tab, and nothing that is made for sharing.
 */
export function postPreview(post: Post): Metadata {
  const title = shorten(post.title, 120) || "Untitled";
  if (post.seenBy !== "everyone") return { title, robots: { index: false, follow: false } };

  const path = `/posts/${post.id}`;
  const description = shorten(post.excerpt.trim() || post.preview || `A post by ${post.author}.`, 200);
  return {
    ...sharedPreview(
      { title, description, path },
      {
        type: "article",
        publishedTime: post.publishedAt,
        authors: [post.author],
        tags: post.tags,
        images: [{ url: `${path}/picture`, width: 1200, height: 630, alt: title }],
      },
    ),
    authors: [{ name: post.author }],
  };
}
