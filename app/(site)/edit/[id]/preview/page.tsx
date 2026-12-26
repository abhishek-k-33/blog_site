import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { LinkDots } from "@/components/link-dots";
import { PostSheet } from "@/components/post-sheet";
import { getViewer } from "@/lib/auth/viewer";
import { idParam } from "@/lib/params";
import { cleanPost, plainText } from "@/lib/posts/html";
import { readOwnPost } from "@/lib/posts/own";
import { supabaseForRequest } from "@/lib/supabase/client";

export const metadata: Metadata = { title: "Preview", robots: { index: false, follow: false } };

/** The saved text as readers will see it: the same cleaning, sheet and sizes as the page of the post. */
export default async function PreviewPage({ params }: PageProps<"/edit/[id]/preview">) {
  const id = idParam((await params).id);
  const [viewer, supabase] = await Promise.all([getViewer(), supabaseForRequest()]);
  if (!viewer || !supabase) redirect(`/login?next=${encodeURIComponent(id ? `/edit/${id}` : "/")}`);
  const post = id && (await readOwnPost(supabase, viewer.id, id));
  if (!post) notFound();

  const { title, content, coverUrl, coverAlt, tags } = post.raw;
  return (
    <div className="reading">
      <div className="min-w-0 desk:col-start-2">
        <section className="sheet notice preview-bar" aria-labelledby="preview">
          <div>
            <h1 id="preview">This is a preview</h1>
            <p>
              {post.published && !post.waiting
                ? "This is what readers see now."
                : "Only you can see this. Readers get it when you publish."}
            </p>
          </div>
          <Link className="btn" href={`/edit/${post.id}`}>
            Keep writing
            <LinkDots />
          </Link>
        </section>
        <PostSheet
          post={{
            title: title.trim() ? title : "No title yet",
            content,
            textLength: plainText(cleanPost(content)).length,
            cover: coverUrl ? { url: coverUrl, alt: coverAlt } : null,
            tags,
          }}
        />
      </div>
    </div>
  );
}
