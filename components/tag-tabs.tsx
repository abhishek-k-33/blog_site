import { getViewer } from "@/lib/auth/viewer";
import { tagPath } from "@/lib/params";
import { Tabs } from "./tabs";

type Props = {
  tags: string[];
  /** The tag of this page. */
  current?: string;
  /** This is the page with posts by people you follow. */
  following?: boolean;
};

/**
 * "All posts" and the tags used most. The current tag is always in the row. Signed-in people
 * also have "Following" at the end.
 */
export async function TagTabs({ tags, current, following }: Props) {
  const names = current && !tags.includes(current) ? [current, ...tags] : tags;
  const viewer = await getViewer();
  return (
    <div className="mt-12 mb-6 max-phone:mt-6 max-phone:mb-4">
      <Tabs
        label="Tags"
        tabs={[
          { href: "/", label: "All posts" },
          ...names.map((name) => ({ href: tagPath(name), label: name })),
          ...(viewer ? [{ href: "/following", label: "Following", end: true }] : []),
        ]}
        current={following ? "/following" : current ? tagPath(current) : "/"}
      />
    </div>
  );
}
