import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { lineOf, type Activity } from "./log";

const entry = (more: Partial<Activity>): Activity => ({
  id: 1,
  action: "hide_post",
  by_you: true,
  created_at: "2026-12-27T10:00:00Z",
  target_type: "post",
  target_id: "x",
  name: "Soup",
  other_name: null,
  details: {},
  files: 0,
  ...more,
});
const say = (more: Partial<Activity>) =>
  lineOf(entry(more))
    .parts.map((part) => (typeof part === "string" ? part : `[${part.name}]`))
    .join("");

describe("the activity log in sentences", () => {
  it("says what happened", () => {
    expect(say({})).toBe("You hid [Soup]");
    expect(lineOf(entry({ details: { reason: "Advert", reports: 2 } })).more).toBe(
      "Reason: Advert This closed 2 reports.",
    );
    expect(
      say({ action: "merge_tags", target_type: "tag", details: { from: "walk", into: "Walks", posts: 1 } }),
    ).toBe("You merged the tag [walk] into [Walks]");
    expect(say({ action: "link_post_owner", other_name: "mossy", details: { from: null, to: "1" } })).toBe(
      "You linked [Soup] to [mossy]",
    );
    expect(say({ action: "link_post_owner", other_name: "mossy", details: { from: "1", to: null } })).toBe(
      "You undid the link of [Soup] to [mossy]",
    );
    expect(say({ action: "update_settings", details: { signups_open: false, notice: "Hi" } })).toBe(
      "You turned new sign-ups off and changed the notice",
    );
    expect(say({ action: "update_settings", details: {} })).toBe(
      "You saved the site switches without a change",
    );
  });

  it("does not call a comment shown when the author of the post still hides it", () => {
    const shown = { action: "restore_comment", target_type: "comment" };
    expect(say({ ...shown, details: { author_hides: false } })).toBe(
      "You showed a comment under [Soup] again",
    );
    const still = { ...shown, details: { author_hides: true } };
    expect(say(still)).toBe("You stopped hiding a comment under [Soup]");
    expect(lineOf(entry(still)).more).toBe("The author of the post still hides it.");
  });

  it("works when the post, the comment or the person is gone", () => {
    expect(say({ name: null })).toBe("You hid a post that is not here any more");
    expect(say({ name: "" })).toBe("You hid [a post without a title]");
    expect(say({ action: "hide_comment", target_type: "comment", name: null })).toBe(
      "You hid a comment that is not here any more",
    );
    expect(say({ action: "pause_user", target_type: "user", name: null, by_you: false })).toBe(
      "An earlier admin paused an account that is deleted now",
    );
    expect(say({ action: "delete_post", name: null, details: { title: "Old" } })).toBe(
      "You deleted [Old] forever",
    );
  });

  it("has words for every action that the database writes down", () => {
    const folder = "supabase/migrations";
    const text = readdirSync(folder)
      .map((file) => readFileSync(`${folder}/${file}`, "utf8"))
      .join("\n");
    const calls = [...text.matchAll(/perform blog_private\.log_admin\(([^,]+),/g)].map((call) => call[1]);
    const actions = new Set(calls.flatMap((call) => [...call.matchAll(/'(\w+)'/g)].map((found) => found[1])));
    expect(actions.size).toBeGreaterThan(12);
    for (const action of actions) expect(say({ action }), action).not.toContain("no words");
    expect(say({ action: "fly" })).toContain("no words");
  });
});
