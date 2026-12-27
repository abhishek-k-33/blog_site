import { DoorHeader, SiteFooter } from "@/components/site-header";
import { SiteNotice } from "@/components/site-notice";

export default function DoorLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <DoorHeader />
      <SiteNotice />
      <main className="wrap">{children}</main>
      <SiteFooter />
    </>
  );
}
