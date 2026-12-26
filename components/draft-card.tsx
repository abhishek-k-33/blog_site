import Link from "next/link";
import { editedDate } from "@/lib/dates";
import { bigWords, kindOf } from "@/lib/posts/card";
import type { DraftCard as Draft } from "@/lib/posts/read";
import { LinkDots } from "./link-dots";

const SIZE = { t7: "big big-t7", t6: "big big-t6", t5: "big" };

/** A draft on your own desk. The whole sheet leads to the editor. */
export function DraftCard({ draft, index }: { draft: Draft; index: number }) {
  const { title, preview, textLength } = draft;
  const isPage = kindOf(textLength) === "page";
  const big = bigWords(preview);
  const name = title.trim() || "No title yet";
  const foot = (
    <div className="foot">
      <time className="first" dateTime={draft.editedAt}>
        {editedDate(draft.editedAt)}
      </time>
      <span>Draft</span>
      <span className="link foot-end">
        Continue
        <LinkDots />
      </span>
    </div>
  );
  const sheet = `sheet ${index % 2 ? "sheet-b" : ""}`;
  const href = `/edit/${draft.id}`;

  return isPage ? (
    <div className="pile">
      <Link className={`${sheet} page`} href={href}>
        <h3>{name}</h3>
        <p className="peek">{preview}</p>
        {foot}
      </Link>
    </div>
  ) : (
    <Link className={`${sheet} note`} href={href}>
      <h3>{name}</h3>
      {textLength > 0 && <p className={SIZE[big.size]}>{big.text}</p>}
      {foot}
    </Link>
  );
}
