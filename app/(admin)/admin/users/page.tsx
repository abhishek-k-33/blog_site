import Link from "next/link";
import { DoButton } from "@/components/admin/do-button";
import { End, Find, Panel } from "@/components/admin/list";
import { ShortTime } from "@/components/short-time";
import { adminPage, adminTitle } from "@/lib/admin/account";
import { listAddress, listFrom } from "@/lib/admin/address";
import { plural } from "@/lib/admin/log";
import { readPeople } from "@/lib/admin/read";
import { MAX_REASON } from "@/lib/admin/words";

export const generateMetadata = adminTitle("Users");

const SHOWS = [
  { show: "all", label: "All" },
  { show: "paused", label: "Paused" },
];

export default async function UsersPage({ searchParams }: PageProps<"/admin/users">) {
  const list = listFrom(await searchParams, ["all", "paused"]);
  const { supabase } = await adminPage(listAddress("/admin/users", list, "all"));
  const { rows, more } = await readPeople(supabase, list);

  return (
    <Panel title="Users">
      <Find path="/admin/users" list={list} shows={SHOWS} search="Name or username" />
      <ul className="rows">
        {rows.map((person) => (
          <li key={person.id} className="talk-row person-row">
            <div>
              <p>
                <Link
                  className="font-semibold hover:underline"
                  href={`/profile/${person.username}`}
                  prefetch={false}
                >
                  {person.name}
                </Link>{" "}
                <span className="text-muted">@{person.username}</span>
              </p>
              <p className="text-t1 text-muted">
                Since <ShortTime value={person.joined_at} />, {plural(person.posts, "post")},{" "}
                {plural(person.comments, "comment")}
                {person.is_private && ", private profile"}
              </p>
              {person.paused_at && (
                <p className="text-t1">
                  <b>Paused</b> on <ShortTime value={person.paused_at} />. Reason: {person.pause_reason}
                </p>
              )}
            </div>
            <span className="do">
              {person.is_admin ? (
                <span className="text-muted">You</span>
              ) : person.paused_at ? (
                <DoButton label="Let back in" about={person.name} action={{ do: "unpause", id: person.id }} />
              ) : (
                <DoButton
                  label="Pause"
                  about={person.name}
                  action={{ do: "pause", id: person.id }}
                  ask={{
                    title: `Pause ${person.name}?`,
                    children: (
                      <p>
                        They can still sign in and read, but not write, comment, clap or change anything.
                        Their posts and comments stay up: hide those one by one if you need to.
                      </p>
                    ),
                    fields: [
                      {
                        name: "reason",
                        label: "Reason",
                        hint: "They see this reason on every page.",
                        max: MAX_REASON,
                        rows: 2,
                      },
                    ],
                    go: "Pause",
                    busyText: "Pausing",
                  }}
                />
              )}
            </span>
          </li>
        ))}
      </ul>
      <End
        path="/admin/users"
        list={list}
        usual="all"
        count={rows.length}
        more={more}
        empty={list.show === "paused" ? "Nobody is paused." : "Nobody has an account yet."}
      />
      <p className="mt-4 text-t1 text-muted">Email addresses are private, so they are not shown here.</p>
    </Panel>
  );
}
