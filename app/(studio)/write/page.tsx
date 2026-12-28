import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CannotWrite } from "@/components/writer/cannot-write";
import { Writer } from "@/components/writer/writer";
import { getViewer } from "@/lib/auth/viewer";
import { EMPTY_DRAFT } from "@/lib/writing/draft";

export const metadata: Metadata = { title: "Write", robots: { index: false, follow: false } };

export default async function WritePage() {
  const viewer = await getViewer();
  if (!viewer) redirect("/login?next=/write");
  if (viewer.pausedReason) return <CannotWrite />;
  return <Writer key={viewer.id} userId={viewer.id} post={null} draft={EMPTY_DRAFT} losesParts={false} />;
}
