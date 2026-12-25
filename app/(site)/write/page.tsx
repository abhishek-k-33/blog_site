import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Stage } from "@/components/stage";
import { getViewer } from "@/lib/auth/viewer";

export const metadata: Metadata = { title: "Write" };

/** Placeholder: the editor comes in M5. */
export default async function WritePage() {
  if (!(await getViewer())) redirect("/login?next=/write");
  return (
    <Stage title="The editor is not ready yet." pose="sleeping">
      <p>Mero is keeping the chair warm. Soon you can write here.</p>
      <Link className="btn" href="/">
        Back to the start
      </Link>
    </Stage>
  );
}
