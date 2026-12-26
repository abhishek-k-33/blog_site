import Link from "next/link";
import { bigWords, kindOf, readingMinutes } from "@/lib/posts/card";
import type { Card } from "@/lib/posts/read";
import { LinkDots } from "./link-dots";
import { ShortTime } from "./short-time";

type Props = {
  post: Card;
  /** Two drawings of the sheet take turns, so neighbours do not match exactly. */
  index: number;
  /** "person" leaves out the author, who is at the top of the page. "more" is the small one under a post. */
  variant?: "feed" | "person" | "more";
  /** On a tag page: show this tag, not the post's first one. */
  tag?: string;
};

const SIZE = { t7: "big big-t7", t6: "big big-t6", t5: "big" };

/** A post on the desk. The whole sheet is one link. */
export function PostCard({ post, index, variant = "feed", tag = post.tags[0] }: Props) {
  // A post without any text, for example only a picture, shows its title as the big words.
  const words = post.textLength === 0 ? post.title : post.preview;
  const isPage = post.textLength > 0 && kindOf(post.textLength) === "page";
  const sheet = `sheet ${index % 2 ? "sheet-b" : ""} ${post.saved ? "saved" : ""}`;
  const start = (post.excerpt.trim() || post.preview).slice(0, 500);

  const foot = (
    <div className="foot">
      {variant === "person" ? <ShortTime value={post.publishedAt} className="first" /> : <b>{post.author}</b>}
      {variant !== "more" && tag && <span>{tag}</span>}
      {variant !== "person" && <ShortTime value={post.publishedAt} />}
      {isPage && <span>{readingMinutes(post.wordCount, post.textLength)} min</span>}
      {post.saved && <span>Saved</span>}
      {post.limited && !(variant === "person" && post.limited === "Private") && (
        <span className="font-semibold text-text">{post.limited}</span>
      )}
      {post.waiting && <span className="font-semibold text-text">Changes not public yet</span>}
      <LinkDots />
    </div>
  );

  if (isPage && variant !== "more") {
    return (
      <div className="pile">
        <Link className={`${sheet} page`} href={`/posts/${post.id}`}>
          <h3>{post.title}</h3>
          <p className="peek">{start}</p>
          {foot}
        </Link>
      </div>
    );
  }
  if (isPage) {
    return (
      <Link className={`${sheet} note`} href={`/posts/${post.id}`}>
        <h3 className="big">{post.title}</h3>
        <p className="peek">{start}</p>
        {foot}
      </Link>
    );
  }
  const big = bigWords(words);
  return (
    <Link className={`${sheet} note`} href={`/posts/${post.id}`}>
      {post.textLength === 0 ? (
        <h3 className={SIZE[big.size]}>{big.text}</h3>
      ) : (
        <>
          <h3>{post.title}</h3>
          <p className={SIZE[big.size]}>{big.text}</p>
        </>
      )}
      {foot}
    </Link>
  );
}
