"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Icon } from "./icon";

/** The search field in the header, and on small screens on the search page. Works without JavaScript. */
export function SearchBox({ onPage }: { onPage?: boolean }) {
  const pathname = usePathname();
  const asked = useSearchParams().get("q") ?? "";
  const words = pathname === "/search" ? asked : "";
  return (
    <form
      className={onPage ? "search search-page" : "search"}
      action="/search"
      role="search"
      aria-label={onPage ? "Search" : "Site search"}
    >
      <Icon name="search" />
      {/* The key puts the new words in when the address changes. */}
      <input
        key={words}
        className="input"
        type="search"
        name="q"
        defaultValue={words}
        maxLength={200}
        placeholder="Search posts"
        aria-label="Search posts"
        enterKeyHint="search"
      />
    </form>
  );
}
