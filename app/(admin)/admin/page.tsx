import Link from "next/link";
import { ActivityList } from "@/components/admin/activity";
import { Desk } from "@/components/admin/desk";
import { Switches } from "@/components/admin/switches";
import { ShortTime } from "@/components/short-time";
import { adminPage, adminTitle } from "@/lib/admin/account";
import { plural } from "@/lib/admin/log";
import { readActivity, readOverview, readSettings } from "@/lib/admin/read";

export const generateMetadata = adminTitle("Overview");

const Number = ({ count, one }: { count: number; one: string }) => (
  <p>
    <b>{count}</b>
    {count === 1 ? one : `${one}s`}
  </p>
);

export default async function OverviewPage() {
  const { supabase } = await adminPage("/admin");
  const [now, settings, latest] = await Promise.all([
    readOverview(supabase),
    readSettings(supabase),
    readActivity(supabase, 1),
  ]);
  const nothing = now.open_reports === 0 && now.old_posts === 0;

  return (
    <div className="stack">
      <section className="sheet panel" aria-labelledby="waiting">
        <h2 id="waiting">Waiting for you</h2>
        {nothing && <p>Nothing. No open reports, and every old post has an owner.</p>}
        <ul className="rows">
          {now.open_reports > 0 && (
            <li>
              <div>
                <b>{plural(now.open_reports, "report")}</b>
                <p className="text-t1 text-muted">
                  {now.open_reports === 1 ? "From " : "Oldest from "}
                  <ShortTime value={now.oldest_report ?? ""} />
                </p>
              </div>
              <Link className="btn" href="/admin/reports">
                Read reports
              </Link>
            </li>
          )}
          {now.old_posts > 0 && (
            <li>
              <div>
                <b>{plural(now.old_posts, "old post")} without an owner</b>
                <p className="text-t1 text-muted">Link each one to an account, or leave it as it is</p>
              </div>
              <Link className="btn" href="/admin/old-posts">
                Find owners
              </Link>
            </li>
          )}
        </ul>
      </section>

      <section className="sheet sheet-b panel" aria-labelledby="new">
        <h2 id="new">New in the last 7 days</h2>
        <div className="nums">
          <Number count={now.new_people} one="user" />
          <Number count={now.new_posts} one="post" />
          <Number count={now.new_comments} one="comment" />
        </div>
      </section>

      <div className="two">
        <section className="sheet panel" aria-labelledby="switches">
          <h2 id="switches">Site switches</h2>
          <Desk>
            <Switches
              signups={settings.signups_open}
              comments={settings.comments_open}
              notice={settings.notice}
              seen={settings.updated_at}
            />
          </Desk>
        </section>
        <section className="sheet sheet-b panel" aria-labelledby="latest">
          <h2 id="latest">Latest activity</h2>
          {latest.rows.length === 0 ? (
            <p>Nothing yet. What you do here is written down.</p>
          ) : (
            <>
              <ActivityList entries={latest.rows.slice(0, 3)} />
              <Link className="tap mt-2" href="/admin/log">
                <span>Full log</span>
              </Link>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
