"use client";

import { DidNotLoad } from "@/components/did-not-load";

/** The list at the left stays. The reason is in the server log. */
export default function AdminError({ retry }: { retry: () => void }) {
  return <DidNotLoad retry={retry} />;
}
