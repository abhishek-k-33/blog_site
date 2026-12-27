import { ActivityList } from "@/components/admin/activity";
import { End, Panel } from "@/components/admin/list";
import { adminPage, adminTitle } from "@/lib/admin/account";
import { listAddress, listFrom } from "@/lib/admin/address";
import { readActivity } from "@/lib/admin/read";
import { deletedPostTools } from "@/lib/supabase/secret";

export const generateMetadata = adminTitle("Activity log");

export default async function LogPage({ searchParams }: PageProps<"/admin/log">) {
  const list = { ...listFrom(await searchParams, ["all"]), id: null, words: "" };
  const { supabase } = await adminPage(listAddress("/admin/log", list, "all"));
  const { rows, more } = await readActivity(supabase, list.page);
  return (
    <Panel title="Activity log">
      <p className="mb-3">Everything that was done here, the newest first. Nobody can change it.</p>
      <ActivityList entries={rows} full canRemove={deletedPostTools() !== null} />
      <End
        path="/admin/log"
        list={list}
        usual="all"
        count={rows.length}
        more={more}
        empty="Nothing yet. What you do here is written down."
      />
    </Panel>
  );
}
