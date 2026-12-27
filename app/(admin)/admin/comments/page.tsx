import Link from "next/link";
import { Hide, ShowAgain } from "@/components/admin/hide";
import { End, Find, Panel } from "@/components/admin/list";
import { ShortTime } from "@/components/short-time";
import { adminPage, adminTitle } from "@/lib/admin/account";
import { listAddress, listFrom } from "@/lib/admin/address";
import { plural } from "@/lib/admin/log";
import { readAdminComments } from "@/lib/admin/read";

export const generateMetadata = adminTitle("Comments");

const SHOWS = [
  { show: "all", label: "All" },
  { show: "hidden", label: "Hidden" },
  { show: "reported", label: "Reported" },
];

export default async function CommentsPage({ searchParams }: PageProps<"/admin/comments">) {
  const list = listFrom(await searchParams, ["all", "hidden", "reported"]);
  const { supabase } = await adminPage(listAddress("/admin/comments", list, "all"));
  const { rows, more } = await readAdminComments(supabase, list);

  return (
    <Panel title="Comments">
      <Find path="/admin/comments" list={list} shows={SHOWS} search="Words or name" />
      <ul className="rows">
        {rows.map((comment) => {
          const name = comment.author ?? "Unknown";
          return (
            <li key={comment.id} className="talk-row person-row">
              <div>
                <p className="text-t1 text-muted">
                  {comment.username ? (
                    <Link
                      className="font-semibold text-text hover:underline"
                      href={`/profile/${comment.username}`}
                      prefetch={false}
                    >
                      {name}
                    </Link>
                  ) : (
                    <b className="text-text">{name}</b>
                  )}{" "}
                  {comment.is_reply ? "replied" : "wrote"} under{" "}
                  <Link
                    className="underline"
                    href={`/posts/${comment.post_id}#comment-${comment.id}`}
                    prefetch={false}
                  >
                    {comment.post_title || "a post without a title"}
                  </Link>
                  , <ShortTime value={comment.created_at} />
                </p>
                <p className="whitespace-pre-line">{comment.body}</p>
                {comment.hidden_by === "admin" && (
                  <p className="text-t1">
                    <b>Hidden</b> on <ShortTime value={comment.hidden_at!} />. Reason: {comment.hidden_reason}
                    {comment.author_hides && (
                      <span className="block">
                        The author of the post hides it too, so it stays hidden when you stop.
                      </span>
                    )}
                  </p>
                )}
                {comment.hidden_by === "author" && (
                  <p className="text-t1">
                    <b>Hidden</b> by the author of the post, who can show it again. If you hide it too, only
                    you can.
                  </p>
                )}
                {comment.reports > 0 && (
                  <Link className="text-t1 font-semibold underline" href="/admin/reports">
                    {plural(comment.reports, "report")}
                  </Link>
                )}
              </div>
              <span className="do">
                {comment.hidden_by === "admin" ? (
                  <ShowAgain about="comment" id={comment.id} name={name} stop={comment.author_hides} />
                ) : (
                  <Hide about="comment" id={comment.id} name={name} reports={comment.reports} />
                )}
              </span>
            </li>
          );
        })}
      </ul>
      <End
        path="/admin/comments"
        list={list}
        usual="all"
        count={rows.length}
        more={more}
        empty={
          {
            all: "Nobody has commented yet.",
            hidden: "No comment is hidden.",
            reported: "No comment has an open report.",
          }[list.show]
        }
      />
    </Panel>
  );
}
