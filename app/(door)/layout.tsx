import { DoorHeader, SiteFooter } from "@/components/site-header";

export default function DoorLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <DoorHeader />
      <main className="wrap">{children}</main>
      <SiteFooter />
    </>
  );
}
