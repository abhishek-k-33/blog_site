import type { Metadata } from "next";
import Link from "next/link";
import { MoreLink } from "@/components/feed";
import { PostCard } from "@/components/post-card";
import { SearchBox } from "@/components/search-box";
import { Stage } from "@/components/stage";
import { Tabs } from "@/components/tabs";
import { LAST_PAGE, pageParam, queryParam, tagPath } from "@/lib/params";
import { shorten } from "@/lib/posts/card";
import { readPopularTags, searchPosts } from "@/lib/posts/read";

export const metadata: Metadata = { title: "Search", robots: { index: false } };

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const query = await searchParams;
  const words = queryParam(query.q);
  const page = pageParam(query.page);
  return (
    <>
      <div className="mt-8 max-phone:mt-6 tablet:hidden">
        <SearchBox onPage />
      </div>
      {words ? (
        <Results words={words} page={page} />
      ) : (
        <>
          <h1 className="mt-12 max-phone:mt-6">What are you looking for?</h1>
          <p className="mt-2 text-t3">
            Write a word or two in the search field. It looks in titles and posts.
          </p>
          <TryATag />
        </>
      )}
    </>
  );
}

async function Results({ words, page }: { words: string; page: number }) {
  const { posts, more } = await searchPosts(words, page);
  const shown = shorten(words, 60);
  const address = (to: number) => `/search?${new URLSearchParams({ q: words, page: String(to) })}`;

  if (posts.length === 0 && page === 1) {
    return (
      <>
        <Stage title={`Nothing for "${shown}".`} pose="curious">
          <p>Check the spelling, or try fewer words.</p>
          <Link className="btn" href="/search">
            Clear search
          </Link>
        </Stage>
        <TryATag />
      </>
    );
  }
  return (
    <>
      <h1 className="mt-12 mb-8 wrap-anywhere max-phone:mt-6 max-phone:mb-4">
        {page === 1 ? `Posts with "${shown}"` : `Posts with "${shown}", page ${page}`}
      </h1>
      <h2 className="sr-only">Results</h2>
      {posts.length === 0 && <p className="text-t3">There are no more posts.</p>}
      <div className="desk">
        {posts.map((post, i) => (
          <PostCard key={post.id} post={post} index={i} />
        ))}
      </div>
      {(page > 1 || more) && (
        <nav className="more" aria-label="More results">
          {page > 1 && <MoreLink href={address(page - 1)}>Back</MoreLink>}
          {more && page < LAST_PAGE && <MoreLink href={address(page + 1)}>More results</MoreLink>}
        </nav>
      )}
    </>
  );
}

async function TryATag() {
  const tags = await readPopularTags();
  if (tags.length === 0) return null;
  return (
    <div className="mt-6">
      <Tabs label="Tags" lead="Try a tag" tabs={tags.map((name) => ({ href: tagPath(name), label: name }))} />
    </div>
  );
}
