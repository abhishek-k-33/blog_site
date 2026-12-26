import type { Metadata } from "next";
import Link from "next/link";
import { DraftCard } from "@/components/draft-card";
import { MoreLink } from "@/components/feed";
import { Mero } from "@/components/mero";
import { YourPage } from "@/components/your-page";
import { LAST_PAGE, pageParam } from "@/lib/params";
import { readDrafts } from "@/lib/posts/read";

export const metadata: Metadata = { title: "Your drafts", robots: { index: false } };

export default async function DraftsPage({ searchParams }: PageProps<"/me/drafts">) {
  const query = await searchParams;
  const page = pageParam(query.page);
  return (
    <YourPage current="/me/drafts" news={query.news}>
      {async (viewer) => {
        const { drafts, more } = await readDrafts(viewer.id, page);
        if (drafts.length === 0 && page === 1) return <NoDrafts />;
        return (
          <>
            <h2 className="sr-only">Your drafts</h2>
            <div className="desk">
              {drafts.map((draft, i) => (
                <DraftCard key={draft.id} draft={draft} index={i} />
              ))}
            </div>
            {(more || page > 1) && (
              <nav className="more" aria-label="More drafts">
                {page > 1 && <MoreLink href={`/me/drafts?page=${page - 1}`}>Newer drafts</MoreLink>}
                {more && page < LAST_PAGE && (
                  <MoreLink href={`/me/drafts?page=${page + 1}`}>Older drafts</MoreLink>
                )}
              </nav>
            )}
          </>
        );
      }}
    </YourPage>
  );
}

const NoDrafts = () => (
  <section className="sheet sheet-amber stage">
    <div>
      <h2>No drafts.</h2>
      <p>What you write is kept here until you publish it.</p>
      <Link className="btn" href="/write">
        Write something
      </Link>
    </div>
    <Mero pose="sleeping" />
  </section>
);
