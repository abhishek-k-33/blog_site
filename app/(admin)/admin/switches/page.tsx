import { Panel } from "@/components/admin/list";
import { Switches } from "@/components/admin/switches";
import { adminPage, adminTitle } from "@/lib/admin/account";
import { readSettings } from "@/lib/admin/read";

export const generateMetadata = adminTitle("Site switches");

export default async function SwitchesPage() {
  const { supabase } = await adminPage("/admin/switches");
  const settings = await readSettings(supabase);
  return (
    <Panel title="Site switches">
      <p className="mb-4">They change the whole site at once. Each one asks before it changes.</p>
      <Switches
        signups={settings.signups_open}
        comments={settings.comments_open}
        notice={settings.notice}
        seen={settings.updated_at}
      />
    </Panel>
  );
}
