import Link from "next/link";
import { LinkDots } from "./link-dots";

type Tab = {
  href: string;
  label: string;
  /** At the right of the row. */
  end?: boolean;
};
type Props = {
  label: string;
  tabs: Tab[];
  current?: string;
  /** Words in front of the row, for example "Try a tag". */
  lead?: string;
};

/** Tags and page tabs: plain words, the current one underlined. Scrolls sideways on phones. */
export function Tabs({ label, tabs, current, lead }: Props) {
  return (
    <nav className="tabs" aria-label={label}>
      {lead && <span className="shrink-0 text-t3 text-muted">{lead}</span>}
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          className={tab.end ? "tab-end" : undefined}
          aria-current={tab.href === current ? "page" : undefined}
        >
          {tab.label}
          <LinkDots />
        </Link>
      ))}
    </nav>
  );
}
