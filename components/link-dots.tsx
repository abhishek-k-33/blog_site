"use client";

import { useLinkStatus } from "next/link";

/** Three dots inside a link while its page is on the way. They wait a moment, so quick pages show none. */
export function LinkDots() {
  const { pending } = useLinkStatus();
  return pending ? <span className="dots dots-late" aria-hidden="true" /> : null;
}
