import Link from "next/link";
import { DoButton } from "@/components/admin/do-button";
import { End, Find, Panel } from "@/components/admin/list";
import { ShortTime } from "@/components/short-time";
import { adminPage, adminTitle } from "@/lib/admin/account";
import { listAddress, listFrom } from "@/lib/admin/address";
import { readPosts } from "@/lib/admin/read";

export const generateMetadata = adminTitle("Old posts");

const SHOWS = [
  { show: "unlinked", label: "Without an owner" },
  { show: "linked", label: "Linked" },
];

export default async function OldPostsPage({ searchParams }: PageProps<"/admin/old-posts">) {
  const list = listFrom(await searchParams, ["unlinked", "linked"]);
  const { supabase } = await adminPage(listAddress("/admin/old-posts", list, "unlinked"));
  const { rows, more } = await readPosts(supabase, list);

  return (
    <Panel title="Old posts">
      <p>
        These posts came from the first version of the site without an account. Link one to the account of the
        person who wrote it, or leave it as it is. Nothing here is ever deleted by itself.
      </p>
      <p className="mt-2 mb-5">
        <b className="font-semibold">Linking gives the post away:</b> that person can then change it, hide its
        comments and delete it. If they delete their account, the post stays, with the old name on it. If
        their profile is private, only they and you can see it.
      </p>
      <Find path="/admin/old-posts" list={list} shows={SHOWS} search="Title or name" />
      <ul className="rows admin-rows old-rows">
        {rows.map((post) => {
          const title = post.title || "No title";
          return (
            <li key={post.id}>
              <Link className="font-semibold hover:underline" href={`/posts/${post.id}`} prefetch={false}>
                {title}
              </Link>
              <span>
                {post.old_author}
                {post.username && (
                  <span className="block text-t1 text-muted">
                    linked to{" "}
                    <Link className="underline" href={`/profile/${post.username}`} prefetch={false}>
                      {post.username}
                    </Link>
                  </span>
                )}
              </span>
              <ShortTime value={post.published_at} className="text-t1 text-muted" />
              <span className="do">
                {post.hidden_at && <b>Hidden</b>}
                {post.owner_id ? (
                  <DoButton
                    label="Undo link"
                    about={`of ${title}`}
                    action={{ do: "unlink", id: post.id, before: post.owner_id }}
                    ask={{
                      title: "Undo this link?",
                      children: (
                        <p>
                          {post.username} cannot change the post any more, and the name {post.old_author}{" "}
                          stands on it again. Changes they published stay. Changes they did not publish yet
                          are lost.
                        </p>
                      ),
                      go: "Undo link",
                      busyText: "Undoing",
                    }}
                  />
                ) : (
                  <DoButton
                    label="Link"
                    about={`${title} to an account`}
                    action={{ do: "link", id: post.id, before: null }}
                    ask={{
                      title: "Link this post to an account?",
                      children: (
                        <p>
                          The name on it now is {post.old_author}. The person you choose can then change and
                          delete the post, and their name stands on it. You can undo the link, but not what
                          they did to the post.
                        </p>
                      ),
                      fields: [
                        {
                          name: "username",
                          label: "Username",
                          hint: "As on their page, for example mossy. Make sure that it is really the same person.",
                          max: 31,
                        },
                      ],
                      go: "Link post",
                      busyText: "Linking",
                    }}
                  />
                )}
              </span>
            </li>
          );
        })}
      </ul>
      <End
        path="/admin/old-posts"
        list={list}
        usual="unlinked"
        count={rows.length}
        more={more}
        empty={list.show === "linked" ? "No old post is linked yet." : "Every old post has an owner."}
      />
    </Panel>
  );
}
