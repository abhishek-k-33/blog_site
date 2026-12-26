"use client";

import { useEffect } from "react";
import { pageArrived } from "@/lib/reactions/confirmed";

/** Notes that the server just made this page for this account. Comes before the forms on it. */
export function SignedIn({ userId, page }: { userId: string; page: number }) {
  useEffect(() => pageArrived(userId, page), [userId, page]);
  return null;
}
