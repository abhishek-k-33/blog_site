import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Feed } from "@/components/feed";
import { TagTabs } from "@/components/tag-tabs";
import { cursorParam, tagName, tagParam, tagPath } from "@/lib/params";
import { readFeed, readPopularTags, readTag } from "@/lib/posts/read";
import { sharedPreview } from "@/lib/preview";

const findTag = cache(async (name: string | null) => (name ? readTag(name) : null));

export async function generateMetadata({
  params,
  searchParams,
}: PageProps<"/tags/[name]">): Promise<Metadata> {
  const tag = await findTag(tagName((await params).name));
  if (!tag) notFound();
  return {
    ...sharedPreview({
      title: `Posts about ${tag.name}`,
      description: `Posts with the tag "${tag.name}" on miniblogs.`,
      path: tagPath(tag.name),
    }),
    ...(cursorParam((await searchParams).before) && { robots: { index: false } }),
  };
}

/** All posts with one tag. The same list as on the home page. */
export default async function TagPage({ params, searchParams }: PageProps<"/tags/[name]">) {
  const tag = await findTag(tagParam((await params).name));
  if (!tag) notFound();
  const before = cursorParam((await searchParams).before);
  const [tags, { posts, next }] = await Promise.all([
    readPopularTags(),
    readFeed({ tagId: tag.id, after: before }),
  ]);
  // Its author can see the tag of a draft, but there is nothing to list yet.
  if (posts.length === 0 && !before) notFound();

  return (
    <>
      <h1 className="sr-only">Posts about {tag.name}</h1>
      <TagTabs tags={tags} current={tag.name} />
      <h2 className="sr-only">Posts</h2>
      <Feed posts={posts} next={next} path={tagPath(tag.name)} older={before !== null} tag={tag.name} />
    </>
  );
}
