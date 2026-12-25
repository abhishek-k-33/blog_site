import type { Metadata } from "next";
import Link from "next/link";
import { Stage } from "@/components/stage";

export const metadata: Metadata = { title: "Search" };

/** Placeholder: search comes with reading, in M4. */
export default function SearchPage() {
  return (
    <Stage title="Search is not ready yet." pose="curious">
      <p>It comes together with the posts.</p>
      <Link className="btn" href="/">
        Back to the start
      </Link>
    </Stage>
  );
}
