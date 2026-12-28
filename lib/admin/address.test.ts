import { describe, expect, it } from "vitest";
import { afterCode, codePath, listAddress, listFrom } from "./address";

describe("where to go after the code", () => {
  it("only to pages of this site", () => {
    expect(afterCode("/admin/posts?show=hidden")).toBe("/admin/posts?show=hidden");
    expect(afterCode("/settings")).toBe("/settings");
    expect(afterCode("/new-password")).toBe("/new-password");
    for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", undefined, "", ["/a"]]) {
      expect(afterCode(bad)).toBe("/admin");
    }
  });
  it("never back to the page with the code", () => {
    expect(afterCode(codePath("/admin"))).toBe("/admin");
  });
});

describe("a list in the address", () => {
  const shows = ["all", "hidden"] as const;
  it("leaves out what makes no sense", () => {
    const usual = { show: "all", words: "", page: 1, id: null };
    expect(listFrom({}, shows)).toEqual(usual);
    expect(listFrom({ show: "drafts", page: "-3", id: "1 or 1=1", q: "  " }, shows)).toEqual(usual);
    expect(listFrom({ show: ["hidden", "all"], page: "x" }, shows)).toEqual(usual);
  });
  it("gives back the same list from its address", () => {
    const list = { show: "hidden" as const, words: "a & b", page: 3, id: null };
    const address = listAddress("/admin/posts", list, "all");
    expect(address).toBe("/admin/posts?show=hidden&q=a+%26+b&page=3");
    expect(listFrom(Object.fromEntries(new URL(address, "http://x").searchParams), shows)).toEqual(list);
    expect(listAddress("/admin/posts", { show: "all", page: 1 }, "all")).toBe("/admin/posts");
  });
});
