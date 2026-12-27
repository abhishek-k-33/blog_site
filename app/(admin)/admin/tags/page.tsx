import Link from "next/link";
import { DoButton } from "@/components/admin/do-button";
import { End, Find, Panel } from "@/components/admin/list";
import { adminPage, adminTitle } from "@/lib/admin/account";
import { listAddress, listFrom } from "@/lib/admin/address";
import { plural } from "@/lib/admin/log";
import { readTags } from "@/lib/admin/read";
import { tagPath } from "@/lib/params";

export const generateMetadata = adminTitle("Tags");

export default async function TagsPage({ searchParams }: PageProps<"/admin/tags">) {
  const list = listFrom(await searchParams, ["all"]);
  const { supabase } = await adminPage(listAddress("/admin/tags", list, "all"));
  const { rows, more } = await readTags(supabase, list);

  return (
    <Panel title="Tags">
      <Find path="/admin/tags" list={{ ...list, id: null }} search="Tag" />
      <ul className="rows">
        {rows.map((tag) => {
          const total = tag.posts + tag.drafts;
          const changes = `${plural(tag.posts, "post")}${tag.drafts > 0 ? ` and ${plural(tag.drafts, "draft")}` : ""}`;
          return (
            <li key={tag.id} className="talk-row">
              <div>
                <Link className="font-semibold hover:underline" href={tagPath(tag.name)} prefetch={false}>
                  {tag.name}
                </Link>
                <p className="text-t1 text-muted">{changes}</p>
              </div>
              <span className="do">
                <DoButton
                  label="Rename"
                  about={tag.name}
                  action={{ do: "rename-tag", id: tag.id, before: tag.name }}
                  ask={{
                    title: "Rename this tag?",
                    children: (
                      <p>
                        <b>{changes}</b> will {total === 1 ? "have" : "all have"} the new name. The old
                        address of the tag stops working.
                      </p>
                    ),
                    fields: [{ name: "name", label: "New name", max: 40, start: tag.name }],
                    go: "Rename",
                    busyText: "Renaming",
                  }}
                />
                <DoButton
                  label="Merge"
                  about={tag.name}
                  action={{ do: "merge-tags", id: tag.id, before: tag.name }}
                  ask={{
                    title: "Merge this tag into another?",
                    children: (
                      <p>
                        <b>{changes}</b> with the tag {tag.name} will have the other tag instead, and{" "}
                        {tag.name} is gone. This cannot be undone in one step.
                      </p>
                    ),
                    fields: [
                      {
                        name: "into",
                        label: "Name of the other tag",
                        hint: "It has to exist already.",
                        max: 40,
                      },
                    ],
                    go: "Merge",
                    busyText: "Merging",
                  }}
                />
              </span>
            </li>
          );
        })}
      </ul>
      <End
        path="/admin/tags"
        list={{ ...list, id: null }}
        usual="all"
        count={rows.length}
        more={more}
        empty="No published post has a tag."
      />
      <p className="mt-4 text-t1 text-muted">
        Tags that are only on drafts are private, so they are not listed. Somebody who is changing a post
        right now can still save the old name again.
      </p>
    </Panel>
  );
}
