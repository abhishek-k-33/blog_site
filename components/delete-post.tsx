"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { deletePost } from "@/app/(site)/posts/[id]/actions";
import { clearPost } from "@/lib/writing/copies";
import { AskBox } from "./ask-box";

type Props = {
  /** The account this page was opened with. */
  userId: string;
  id: string;
  title: string;
  draft: boolean;
  /** Comments that go with it. */
  comments: number;
  /** Called when the post is gone, before the page changes. */
  onDeleted?: () => void;
};

/** The Delete button of your own post, with the box that asks first. */
export function DeletePost({ userId, id, title, draft, comments, onDeleted }: Props) {
  const [asking, setAsking] = useState(false);
  const router = useRouter();
  const what = draft ? "draft" : "post";

  const remove = async () => {
    const problem = await deletePost(id, userId).catch(
      () => "We could not delete it. Load this page again, then try once more.",
    );
    if (problem) return problem;
    onDeleted?.();
    try {
      clearPost(localStorage, userId, id);
    } catch {
      // Storage is blocked, so there are no copies.
    }
    router.replace(draft ? "/me/drafts?news=deleted" : "/me?news=deleted");
    router.refresh();
    // The box stays until the next page is there.
    return new Promise<null>(() => {});
  };

  return (
    <>
      <button type="button" className="btn btn-danger" onClick={() => setAsking(true)}>
        Delete{onDeleted && ` ${what}`}
      </button>
      {asking && (
        <AskBox
          title={title.trim() ? `Delete "${title.trim()}"?` : `Delete this ${what}?`}
          keep="Keep it"
          go="Delete for good"
          busyText="Deleting"
          onGo={remove}
          onClose={() => setAsking(false)}
        >
          <p>
            {draft
              ? "This deletes the draft and its pictures for good. "
              : comments === 0
                ? "This deletes the post and its claps for good. "
                : `This deletes the post, its claps and its ${comments} ${comments === 1 ? "comment" : "comments"} for good. `}
            Nobody can bring it back, not even us.
          </p>
        </AskBox>
      )}
    </>
  );
}
