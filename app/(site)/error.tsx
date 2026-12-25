"use client";

import { DidNotLoad } from "@/components/did-not-load";

/** A page could not read what it needs. The header stays, and the reason is in the server log. */
export default function SiteError({ retry }: { retry: () => void }) {
  return <DidNotLoad retry={retry} wholePage />;
}
