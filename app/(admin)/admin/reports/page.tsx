import Link from "next/link";
import { DoButton } from "@/components/admin/do-button";
import { Hide } from "@/components/admin/hide";
import { End, Find, Panel } from "@/components/admin/list";
import { ShortTime } from "@/components/short-time";
import { adminPage, adminTitle } from "@/lib/admin/account";
import { listAddress, listFrom } from "@/lib/admin/address";
import { plural } from "@/lib/admin/log";
import { readReports } from "@/lib/admin/read";
import { MAX_NOTE } from "@/lib/admin/words";

export const generateMetadata = adminTitle("Reports");

const SHOWS = [
  { show: "open", label: "Open" },
  { show: "closed", label: "Closed" },
];

export default async function ReportsPage({ searchParams }: PageProps<"/admin/reports">) {
  const list = listFrom(await searchParams, ["open", "closed"]);
  const { supabase } = await adminPage(listAddress("/admin/reports", list, "open"));
  const { rows, more } = await readReports(supabase, list);

  return (
    <Panel title="Reports">
      <p className="mb-5">
        Hide the thing that was reported, or dismiss the report. The person who wrote it never learns that
        there was a report. You do not see who sent it either.
      </p>
      <Find path="/admin/reports" list={list} shows={SHOWS} />
      <ul className="rows">
        {rows.map((item) => {
          const open = item.outcome === "open";
          const name =
            item.about === "post" ? item.title || "the post without a title" : (item.author ?? "Unknown");
          const isDraft = item.item_text === null;
          return (
            <li key={`${item.about}-${item.item_id}-${item.closed_at}`} className="talk-row">
              <div>
                <p className="text-t1 text-muted">
                  {isDraft ? (
                    `A ${item.about === "post" ? "post" : "comment under a post"} that is a draft now, so it is private`
                  ) : (
                    <>
                      {item.about === "post" ? "Post " : "Comment under "}
                      <Link
                        className="font-semibold text-text underline"
                        href={
                          item.about === "post"
                            ? `/posts/${item.post_id}`
                            : `/posts/${item.post_id}#comment-${item.item_id}`
                        }
                        prefetch={false}
                      >
                        {item.title || "without a title"}
                      </Link>{" "}
                      by {item.author ?? "Unknown"}
                      {item.username && ` (@${item.username})`}
                    </>
                  )}
                </p>
                {!isDraft && (
                  <blockquote className="admin-quote">
                    {item.item_text || "No text, only pictures."}
                  </blockquote>
                )}
                <ul className="mt-2">
                  {item.reports.map((report) => (
                    <li key={report.id}>
                      <b>{report.reason}</b> <ShortTime value={report.at} className="text-t1 text-muted" />
                    </li>
                  ))}
                </ul>
                {!open && (
                  <p className="text-t1 text-muted">
                    {item.outcome === "resolved" ? "Hidden" : "Dismissed"}{" "}
                    {item.closed_at && <ShortTime value={item.closed_at} />}
                    {item.note && `. Your note: ${item.note}`}
                  </p>
                )}
                {open && item.hidden_by && (
                  <p className="text-t1">
                    <b>Hidden already</b>
                    {item.hidden_by === "author" && " by the author of the post"}
                  </p>
                )}
                {!isDraft && (
                  <Link
                    className="text-t1 underline"
                    href={`/admin/${item.about}s?id=${item.item_id}`}
                    prefetch={false}
                  >
                    See it in the list of {item.about}s
                  </Link>
                )}
              </div>
              {open && (
                <span className="do">
                  {!isDraft && item.hidden_by !== "admin" && (
                    <Hide about={item.about} id={item.item_id} name={name} reports={item.reports.length} />
                  )}
                  <DoButton
                    label="Dismiss"
                    about={`${plural(item.reports.length, "report")} about ${item.about === "post" ? name : `the comment by ${name}`}`}
                    action={{
                      do: "dismiss",
                      about: item.about,
                      id: item.item_id,
                      seen: item.reports.map(({ id }) => id),
                    }}
                    ask={{
                      title:
                        item.reports.length === 1
                          ? "Dismiss this report?"
                          : `Dismiss ${item.reports.length} reports?`,
                      children: <p>The {item.about} stays as it is, and nobody is told.</p>,
                      fields: [
                        { name: "note", label: "Note", hint: "Only for you.", max: MAX_NOTE, optional: true },
                      ],
                      go: "Dismiss",
                      busyText: "Dismissing",
                    }}
                  />
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <End
        path="/admin/reports"
        list={list}
        usual="open"
        count={rows.length}
        more={more}
        empty={list.show === "closed" ? "No report was closed yet." : "No open reports."}
      />
    </Panel>
  );
}
