import { siteSettings } from "@/lib/site-settings";

/** What the admin wants everybody to know. Plain text, one line of words under the header. */
export async function SiteNotice() {
  const { notice } = await siteSettings();
  if (!notice.trim()) return null;
  return (
    <aside className="site-notice" aria-label="Notice">
      <p className="wrap">{notice}</p>
    </aside>
  );
}
