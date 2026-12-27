"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { PAGE_CHANGE } from "@/lib/page-change";

/** Longer than any page should take. Then the line goes away, also when no page ever came. */
const GIVE_UP = 15_000;

const withoutHash = (url: string) => new URL(url, window.location.href).href.split("#")[0];

/**
 * A line along the top while the next page is on its way, so a click is never without an
 * answer. It waits a moment (in the CSS), so quick pages show none.
 */
export function LoadingLine() {
  const here = `${usePathname()}?${useSearchParams()}`;
  const [state, setState] = useState({ here, loading: false });
  // Another address: the page has arrived.
  if (state.here !== here) setState({ here, loading: false });
  const loading = state.loading && state.here === here;

  useEffect(() => {
    const start = (event: Event) => {
      const next = withoutHash((event as CustomEvent<string>).detail);
      // Next.js tells it from inside the page change, and React shows what is set in there only
      // when the page has arrived. So set it just after.
      setTimeout(() => {
        // A link to the page you are on, or to a place on it, does not change the address.
        if (next !== withoutHash(window.location.href)) setState((now) => ({ ...now, loading: true }));
      });
    };
    window.addEventListener(PAGE_CHANGE, start);
    return () => window.removeEventListener(PAGE_CHANGE, start);
  }, []);

  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => setState((now) => ({ ...now, loading: false })), GIVE_UP);
    return () => clearTimeout(timer);
  }, [loading]);

  return loading ? <div className="loading-line" aria-hidden="true" /> : null;
}
