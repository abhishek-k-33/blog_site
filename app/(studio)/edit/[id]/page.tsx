import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { DeletePost } from "@/components/delete-post";
import { SiteFrame } from "@/components/site-frame";
import { CannotWrite } from "@/components/writer/cannot-write";
import { Writer } from "@/components/writer/writer";
import { getViewer } from "@/lib/auth/viewer";
import { idParam } from "@/lib/params";
import { isOnlyWords, plainText } from "@/lib/posts/html";
import { forEditor, losesParts, readOwnPost } from "@/lib/posts/own";
import { readCounts } from "@/lib/posts/read";
import { supabaseForRequest } from "@/lib/supabase/client";
import { MAX_REQUEST } from "@/lib/writing/draft";

// Never the title: this page is for one person.
export const metadata: Metadata = { title: "Edit", robots: { index: false, follow: false } };

export default async function EditPage({ params }: PageProps<"/edit/[id]">) {
  const id = idParam((await params).id);
  const [viewer, supabase] = await Promise.all([getViewer(), supabaseForRequest()]);
  // The same for everybody without an account, whether the post exists or not.
  if (!viewer || !supabase) redirect(`/login?next=${encodeURIComponent(id ? `/edit/${id}` : "/")}`);
  // Somebody else's post, a missing one and a wrong address all look the same.
  const post = id && (await readOwnPost(supabase, viewer.id, id));
  if (!post) notFound();
  if (viewer.pausedReason) return <CannotWrite />;

  const { comments } = await readCounts(post.id);
  const { version, published, waiting } = post;
  const draft = forEditor(post);

  if (Buffer.byteLength(JSON.stringify(draft)) > MAX_REQUEST) {
    return (
      <SiteFrame>
        <h1 className="mt-8 text-t5">This post is too big for the editor</h1>
        <p className="mt-3 mb-6 max-w-[34em] text-t3">
          It is an old post with pictures stored inside its text. You can read it and delete it, but not
          change it here. Nothing is wrong with the post itself.
        </p>
        <div className="pair">
          <Link className="btn" href={`/posts/${post.id}`}>
            See the post
          </Link>
          <DeletePost
            userId={viewer.id}
            id={post.id}
            title={draft.title}
            draft={!published}
            comments={comments}
          />
        </div>
      </SiteFrame>
    );
  }
  return (
    <Writer
      // Another post is another editor, never the same one with new words.
      key={post.id}
      userId={viewer.id}
      drawn={randomUUID()}
      post={{ id: post.id, version, published, waiting, comments }}
      draft={draft}
      words={isOnlyWords(draft.content) ? plainText(draft.content).length : null}
      losesParts={losesParts(post)}
    />
  );
}
