import { getViewer } from "@/lib/auth/viewer";
import { SiteNotice } from "./site-notice";
import { SiteFooter, SiteHeader } from "./site-header";

/** Header, page, footer, and a note for paused accounts. */
export async function SiteFrame({ children }: { children: React.ReactNode }) {
  const viewer = await getViewer();
  return (
    <>
      <SiteHeader />
      <SiteNotice />
      <main className="wrap pb-12">
        {viewer?.pausedReason && (
          <section className="sheet mt-8 px-8 pt-7 pb-8" aria-labelledby="paused">
            <h2 id="paused" className="text-t4">
              Your account is paused
            </h2>
            <p className="mt-2 pr-9 wrap-anywhere">
              You can read everything, but not write or change anything. Reason: {viewer.pausedReason}
            </p>
          </section>
        )}
        {children}
      </main>
      <SiteFooter />
    </>
  );
}
