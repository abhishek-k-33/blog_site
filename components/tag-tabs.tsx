import { tagPath } from "@/lib/params";
import { Tabs } from "./tabs";

/** "All posts" and the tags used most. The current tag is always in the row. */
export function TagTabs({ tags, current }: { tags: string[]; current?: string }) {
  const names = current && !tags.includes(current) ? [current, ...tags] : tags;
  return (
    <div className="mt-12 mb-6 max-phone:mt-6 max-phone:mb-4">
      <Tabs
        label="Tags"
        tabs={[
          { href: "/", label: "All posts" },
          ...names.map((name) => ({ href: tagPath(name), label: name })),
        ]}
        current={current ? tagPath(current) : "/"}
      />
    </div>
  );
}
