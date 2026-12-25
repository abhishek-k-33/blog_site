import type { Metadata } from "next";
import Link from "next/link";
import { SiteFrame } from "@/components/site-frame";
import { Stage } from "@/components/stage";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <SiteFrame>
      <Stage title="This page is not here." pose="surprised">
        <p>The link may be wrong, or the author deleted the post.</p>
        <Link className="btn" href="/">
          See all posts
        </Link>
      </Stage>
    </SiteFrame>
  );
}
