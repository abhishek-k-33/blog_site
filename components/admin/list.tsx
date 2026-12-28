import Link from "next/link";
import { Icon } from "@/components/icon";
import { LinkDots } from "@/components/link-dots";
import { Tabs } from "@/components/tabs";
import { listAddress, type List, type Section } from "@/lib/admin/address";
import { Desk } from "./desk";

type PanelProps = { title: string; children: React.ReactNode };

/** One section of the admin tab on one sheet. */
export const Panel = ({ title, children }: PanelProps) => (
  <section className="sheet panel" aria-labelledby="section">
    <h2 id="section">{title}</h2>
    <Desk>{children}</Desk>
  </section>
);

type FindProps = {
  path: Section;
  list: List;
  /** The first one is the usual one. */
  shows?: { show: string; label: string }[];
  /** The words in the search field. Without it there is no field. */
  search?: string;
};

/** Search and filters. Everything is in the address, so a list can be kept, sent and gone back to. */
export function Find({ path, list, shows = [], search }: FindProps) {
  const usual = shows[0]?.show;
  if (list.id) {
    return (
      <p className="find">
        <span>Only one is shown here.</span>
        <Link className="link" href={path}>
          See all
        </Link>
      </p>
    );
  }
  return (
    <div className="find">
      {search && (
        <form className="search" action={path} role="search" aria-label={search}>
          <Icon name="search" />
          {list.show !== usual && usual && <input type="hidden" name="show" value={list.show} />}
          {/* The key puts the new words in when the address changes. */}
          <input
            key={list.words}
            className="input"
            type="search"
            name="q"
            defaultValue={list.words}
            maxLength={200}
            placeholder={search}
            aria-label={search}
            enterKeyHint="search"
          />
        </form>
      )}
      {shows.length > 0 && (
        <Tabs
          label="Filter"
          tabs={shows.map(({ show, label }) => ({
            href: listAddress(path, { show, words: list.words }, usual),
            label,
          }))}
          current={listAddress(path, { show: list.show, words: list.words }, usual)}
        />
      )}
    </div>
  );
}

type EndProps = { path: Section; list: List; usual?: string; count: number; more: boolean; empty: string };

/** Under a list: the ways to the next and the last page, or why there is nothing. */
export function End({ path, list, usual, count, more, empty }: EndProps) {
  const at = (page: number) => listAddress(path, { ...list, page }, usual);
  const { page, words, id } = list;
  const nothing = id
    ? "This is not here. It may be deleted, or it is a draft now."
    : page > 1
      ? "There is nothing on this page of the list."
      : words
        ? `Nothing found for "${words}".`
        : empty;
  return (
    <>
      {count === 0 && <p className="py-4">{nothing}</p>}
      {(page > 1 || more) && (
        <nav className="admin-pages" aria-label="Pages of this list">
          {page > 1 && (
            <Link className="btn" href={at(page - 1)} rel="prev">
              Back
              <LinkDots />
            </Link>
          )}
          <span className="text-t1 text-muted">Page {page}</span>
          {more && (
            <Link className="btn" href={at(page + 1)} rel="next">
              Next
              <LinkDots />
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
