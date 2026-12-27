import { existsSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { firstPart, isPage, PAGES } from "./pages";

/** The first parts that the folders in app/ make. A "(group)" is not part of an address. */
function folders(at: string): string[] {
  return readdirSync(at, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !["styles"].includes(entry.name))
    .flatMap(({ name }) => (name.startsWith("(") ? folders(`${at}/${name}`) : name));
}

describe("the list of pages", () => {
  it("has every folder of the site but the admin tab", () => {
    const found = new Set(folders("app"));
    expect(found.delete("admin")).toBe(true);
    const files = [
      "",
      "_next",
      "icon.svg",
      "opengraph-image",
      ...(existsSync("public") ? readdirSync("public") : []),
    ];
    expect([...found, ...files].sort()).toEqual([...PAGES].sort());
  });

  it("knows a page by the first part of its address", () => {
    for (const path of [
      "/",
      "/posts/1",
      "/%70osts/1",
      "/tags/a%20b",
      "/opengraph-image-1ab2",
      "/me/drafts",
    ]) {
      expect(isPage(path), path).toBe(true);
    }
  });

  it("does not know the admin tab, however it is written", () => {
    for (const path of [
      "/admin",
      "/admin/posts",
      "/%61dmin",
      "/Admin",
      "/admin.rsc",
      "/admin-x",
      "/zzz",
      "/%",
    ]) {
      expect(isPage(path), path).toBe(false);
    }
    expect(firstPart("/%61dmin/posts")).toBe("admin");
  });
});
