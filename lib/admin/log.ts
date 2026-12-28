import { z } from "zod";

/** The activity log in words. The log keeps numbers and names; the sentences are made here. */

export const activitySchema = z.object({
  id: z.number(),
  action: z.string(),
  by_you: z.boolean(),
  created_at: z.string(),
  target_type: z.string(),
  target_id: z.string(),
  /** Today's title or username. Null when it is gone, or a draft now. */
  name: z.string().nullable(),
  other_name: z.string().nullable(),
  details: z.record(z.string(), z.unknown()),
  /** Picture files of a deleted post that are still stored. */
  files: z.number(),
});
export type Activity = z.output<typeof activitySchema>;

/** Names stand out. They are plain text, never HTML. */
export type Part = string | { name: string };
export type Line = { parts: Part[]; more: string | null };

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
export { plural };

export function lineOf(entry: Activity): Line {
  const { action, details, target_type } = entry;
  const who = entry.by_you ? "You" : "An earlier admin";
  const text = (key: string) => (typeof details[key] === "string" ? (details[key] as string) : "");
  const number = (key: string) => (typeof details[key] === "number" ? (details[key] as number) : 0);

  const named = (name: string | null, gone: string): Part =>
    name === null ? gone : { name: name || "a post without a title" };
  const post = named(entry.name, "a post that is not here any more");
  const person = named(entry.name, "an account that is deleted now");
  const comment: Part[] =
    entry.name === null
      ? ["a comment that is not here any more"]
      : ["a comment under ", { name: entry.name || "a post without a title" }];
  const line = (parts: Part[], more: (string | false)[] = []): Line => ({
    parts: [`${who} `, ...parts],
    more: more.filter(Boolean).join(" ") || null,
  });
  const reason = text("reason") && `Reason: ${text("reason")}`;
  const closed = number("reports") > 0 && `This closed ${plural(number("reports"), "report")}.`;

  switch (action) {
    case "hide_post":
      return line(["hid ", post], [reason, closed]);
    case "restore_post":
      return line(["showed ", post, " again"]);
    case "feature_post":
      return line(["featured ", post]);
    case "unfeature_post":
      return line(["stopped featuring ", post]);
    case "delete_post":
      return line(["deleted ", { name: text("title") || "a post without a title" }, " forever"]);
    case "link_post_owner": {
      const other = named(entry.other_name, "an account that is deleted now");
      return details.to
        ? line(["linked ", post, " to ", other])
        : line(["undid the link of ", post, " to ", other]);
    }
    case "hide_comment":
      return line(["hid ", ...comment], [reason, closed]);
    case "restore_comment":
      return details.author_hides === true
        ? line(["stopped hiding ", ...comment], ["The author of the post still hides it."])
        : line(["showed ", ...comment, " again"]);
    case "dismiss_reports":
    case "resolve_report": {
      const about = target_type === "post" ? [post] : target_type === "comment" ? comment : ["something"];
      const what = number("reports") > 1 ? plural(number("reports"), "report") : "a report";
      return line([
        action === "resolve_report" ? `closed ${what} about ` : `dismissed ${what} about `,
        ...about,
      ]);
    }
    case "pause_user":
      return line(["paused ", person], [reason]);
    case "unpause_user":
      return line(["let ", person, " back in"]);
    case "rename_tag":
      return line(
        ["renamed the tag ", { name: text("from") }, " to ", { name: text("to") }],
        [`${plural(number("posts"), "post")} changed.`],
      );
    case "merge_tags":
      return line(
        ["merged the tag ", { name: text("from") }, " into ", { name: text("into") }],
        [`${plural(number("posts"), "post")} changed.`],
      );
    case "update_settings": {
      const did = [
        typeof details.signups_open === "boolean" &&
          `turned new sign-ups ${details.signups_open ? "on" : "off"}`,
        typeof details.comments_open === "boolean" &&
          `turned comments ${details.comments_open ? "on" : "off"}`,
        typeof details.notice === "string" && (details.notice ? "changed the notice" : "removed the notice"),
      ].filter((words) => words !== false);
      return line(
        [did.join(" and ") || "saved the site switches without a change"],
        [text("notice") && `It says: ${text("notice")}`],
      );
    }
    default:
      // A newer database can know more actions than this page.
      return line([`did something this page has no words for (${action})`]);
  }
}
