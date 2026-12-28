"use client";

import { useEffect, useState } from "react";

type Props = { sections: { id: string; label: string }[] };

/** The list beside the settings. The part you are looking at is underlined. */
export function SideNav({ sections }: Props) {
  const [current, setCurrent] = useState(sections[0].id);

  useEffect(() => {
    const look = () => {
      const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
      const passed = sections.filter(({ id }) => {
        const top = document.getElementById(id)?.getBoundingClientRect().top ?? Infinity;
        return top <= innerHeight * 0.35;
      });
      setCurrent((atEnd && scrollY > 0 ? sections.at(-1) : (passed.at(-1) ?? sections[0]))!.id);
    };
    look();
    addEventListener("scroll", look, { passive: true });
    addEventListener("resize", look);
    return () => {
      removeEventListener("scroll", look);
      removeEventListener("resize", look);
    };
  }, [sections]);

  return (
    <nav aria-label="Settings">
      {sections.map(({ id, label }) => (
        <a key={id} href={`#${id}`} aria-current={id === current ? "true" : undefined}>
          {label}
        </a>
      ))}
    </nav>
  );
}
