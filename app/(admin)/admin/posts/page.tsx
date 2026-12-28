import Link from "next/link";
import { DeleteForever } from "@/components/admin/delete-forever";
import { DoButton } from "@/components/admin/do-button";
import { Hide, ShowAgain } from "@/components/admin/hide";
import { End, Find, Panel } from "@/components/admin/list";
import { ShortTime } from "@/components/short-time";
import { adminPage, adminTitle } from "@/lib/admin/account";
import { listAddress, listFrom } from "@/lib/admin/address";
import { plural } from "@/lib/admin/log";
import { readPosts, type AdminPost } from "@/lib/admin/read";
import { deletedPostTools } from "@/lib/supabase/secret";

export const generateMetadata = adminTitle("Posts");

const SHOWS = [
  { show: "all", label: "All" },
  { show: "hidden", label: "Hidden" },
  { show: "featured", label: "Featured" },
  { show: "reported", label: "Reported" },
];

export default async function PostsPage({ searchParams }: PageProps<"/admin/posts">) {
  const list = listFrom(await searchParams, ["all", "hidden", "featured", "reported"]);
  const { supabase } = await adminPage(listAddress("/admin/posts", list, "all"));
  const { rows, more } = await readPosts(supabase, list);
  const canDelete = deletedPostTools() !== null;

  return (
    <Panel title="Posts">
      <Find path="/admin/posts" list={list} shows={SHOWS} search="Title or author" />
      <ul className="rows admin-rows">
        {rows.length > 0 && (
          <li className="head" aria-hidden="true">
            <span>Title</span>
            <span>Author</span>
            <span>Date</span>
            <span>Status</span>
            <span>Actions</span>
          </li>
        )}
        {rows.map((post) => (
          <li key={post.id}>
            <Link className="font-semibold hover:underline" href={`/posts/${post.id}`} prefetch={false}>
              {post.title || "No title"}
            </Link>
            <span>
              {post.username ? (
                <Link className="hover:underline" href={`/profile/${post.username}`} prefetch={false}>
                  {post.username}
                </Link>
              ) : (
                (post.author ?? "Unknown")
              )}
            </span>
            <ShortTime value={post.published_at} className="text-t1 text-muted" />
            <Status post={post} />
            <span className="do">
              {post.hidden_at ? (
                <ShowAgain about="post" id={post.id} name={post.title || "the post without a title"} />
              ) : (
                <>
                  <DoButton
                    label={post.featured ? "Unfeature" : "Feature"}
                    about={post.title || "the post without a title"}
                    action={{ do: "feature", id: post.id, on: !post.featured }}
                  />
                  <Hide
                    about="post"
                    id={post.id}
                    name={post.title || "the post without a title"}
                    reports={post.reports}
                  />
                </>
              )}
            </span>
            {post.hidden_at && <Hidden post={post} canDelete={canDelete} />}
          </li>
        ))}
      </ul>
      <End
        path="/admin/posts"
        list={list}
        usual="all"
        count={rows.length}
        more={more}
        empty={
          {
            all: "Nobody has published anything yet.",
            hidden: "No post is hidden.",
            featured: "No post is featured.",
            reported: "No post has an open report.",
          }[list.show]
        }
      />
      <p className="mt-4 text-t1 text-muted">
        Only published posts are listed. Drafts, and changes that are not published yet, are private, so you
        cannot read them here. &quot;Featured&quot; is a mark for yourself: readers do not see it.
      </p>
    </Panel>
  );
}

function Status({ post }: { post: AdminPost }) {
  return (
    <span>
      {post.hidden_at ? (
        <b>Hidden</b>
      ) : post.featured ? (
        <b>Featured</b>
      ) : post.is_private ? (
        "Private"
      ) : (
        "Shown"
      )}
      {post.reports > 0 && (
        <Link className="block text-t1 font-semibold underline" href="/admin/reports">
          {plural(post.reports, "report")}
        </Link>
      )}
    </span>
  );
}

/** Under a hidden post: why, and the only place where something can be deleted for good. */
function Hidden({ post, canDelete }: { post: AdminPost; canDelete: boolean }) {
  const goes = [
    plural(post.comments, "comment"),
    plural(post.claps, "clap"),
    post.pictures > 0 && plural(post.pictures, "picture file"),
  ].filter(Boolean);
  return (
    <div className="open">
      <div>
        <p className="font-semibold">
          {post.owner_id ? "Only you and the author can see this post." : "Only you can see this post."}
        </p>
        <p>
          Hidden on <ShortTime value={post.hidden_at!} />. Reason: {post.hidden_reason} You can show it again
          at any time.
        </p>
      </div>
      {canDelete ? (
        <DeleteForever key={post.id} id={post.id} title={post.title}>
          {post.first_site && (
            <p className="mb-2 font-semibold text-text">
              This post is from the first version of the site. The untouched copy in the old tables stays, but
              here the post is gone.
            </p>
          )}
          <p>
            Removes the post for good, with {new Intl.ListFormat("en").format(goes as string[])}. A picture
            that another post shows stays. This cannot be undone.
          </p>
        </DeleteForever>
      ) : (
        <p className="text-t1 text-muted">
          Deleting it forever is not possible now: the secret key of the site is missing, and without it the
          pictures of the post would stay. supabase/README.md says how to set it.
        </p>
      )}
    </div>
  );
}
