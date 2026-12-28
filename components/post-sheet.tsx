import Link from "next/link";
import { cache } from "react";
import { tagPath } from "@/lib/params";
import { isBigLine, isOneLine } from "@/lib/posts/card";
import { cleanPost, isOnlyWords, safeImage } from "@/lib/posts/html";

type Props = {
  post: {
    title: string;
    /** As it is stored. It is cleaned here, every time. */
    content: string;
    textLength: number;
    cover: { url: string; alt: string } | null;
    tags: string[];
  };
};

/** Once per page, however many parts ask. */
const clean = cache(cleanPost);

/** One sentence on a sheet of its own. */
export const isOnOneLine = ({ content, textLength, cover }: Props["post"]) =>
  isOneLine(textLength) && !safeImage(cover?.url) && isOnlyWords(clean(content));

/** The post itself: the page readers see and the author's preview both use this, so they cannot differ. */
export function PostSheet({ post }: Props) {
  const html = clean(post.content);
  const cover = safeImage(post.cover?.url);

  if (isOnOneLine(post)) {
    return (
      <article className="sheet article one">
        {html ? (
          <>
            <h1>{post.title}</h1>
            <div
              className={`one-words ${isBigLine(post.textLength) ? "one-big" : ""}`}
              dangerouslySetInnerHTML={{ __html: html }}
            />
          </>
        ) : (
          <h1 className="one-words one-big">{post.title}</h1>
        )}
        <Tags names={post.tags} />
      </article>
    );
  }
  return (
    <article className="sheet article">
      <Tags names={post.tags} />
      <h1 className={[...post.title].length > 70 ? "long-title" : undefined}>{post.title}</h1>
      {cover && (
        // eslint-disable-next-line @next/next/no-img-element -- any https address, and no inline styles
        <img className="cover" src={cover} alt={post.cover?.alt ?? ""} referrerPolicy="no-referrer" />
      )}
      <div className="prose" dangerouslySetInnerHTML={{ __html: html }} />
    </article>
  );
}

function Tags({ names }: { names: string[] }) {
  if (names.length === 0) return null;
  return (
    <ul className="tags" aria-label="Tags">
      {names.map((name) => (
        <li key={name}>
          <Link href={tagPath(name)}>
            <span className="link">{name}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
