"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { LinkDots } from "@/components/link-dots";
import { SECTIONS } from "@/lib/admin/address";

/** The list of sections. On small screens it is a row that scrolls to the current one. */
export function AdminNav() {
  const here = usePathname();
  const list = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = list.current!;
    const current = nav.querySelector<HTMLElement>("[aria-current]");
    // Not scrollIntoView: that would move the page as well.
    if (current) nav.scrollLeft = current.offsetLeft - nav.offsetLeft - 16;
  }, [here]);
  return (
    <nav ref={list} aria-label="Admin">
      {SECTIONS.map(({ href, label }) => (
        <Link key={href} href={href} prefetch={false} aria-current={href === here ? "page" : undefined}>
          {label}
          <LinkDots />
        </Link>
      ))}
    </nav>
  );
}
