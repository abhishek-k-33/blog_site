import { describe, expect, it, vi } from "vitest";
import { isTitle, removePostPictures, titleToType, type PostPictureTools } from "./pictures";

function storage(files: Record<string, boolean>, remove?: PostPictureTools["removeFiles"]) {
  const left = new Map(Object.entries(files));
  const removeFiles = vi.fn(
    remove ?? (async (names: string[]) => names.forEach((name) => left.delete(name))),
  );
  const find = async () => [...left].map(([file, used]) => ({ file, used }));
  return { left, tools: { find, removeFiles } };
}

describe("removing the pictures of a deleted post", () => {
  it("removes its own and keeps those that another post shows", async () => {
    const { left, tools } = storage({ a: false, b: true, c: false });
    expect(await removePostPictures(tools, "x", vi.fn())).toEqual({ kept: 1, left: false });
    expect([...left.keys()]).toEqual(["b"]);
  });
  it("asks for no more than a hundred at once", async () => {
    const { left, tools } = storage(
      Object.fromEntries(Array.from({ length: 250 }, (_, i) => [`f${i}`, false])),
    );
    await removePostPictures(tools, "x", vi.fn());
    expect(tools.removeFiles.mock.calls.map(([names]) => names.length)).toEqual([100, 100, 50]);
    expect(left.size).toBe(0);
  });
  it("does not call the storage without a reason", async () => {
    const { tools } = storage({});
    expect(await removePostPictures(tools, "x", vi.fn())).toEqual({ kept: 0, left: false });
    expect(tools.removeFiles).not.toHaveBeenCalled();
  });
  it("says so when the storage fails, or only says that it worked", async () => {
    const log = vi.fn();
    const broken = storage({ a: false }, async () => {
      throw new Error("no");
    });
    expect(await removePostPictures(broken.tools, "x", log)).toEqual({ kept: 0, left: true });
    expect(log).toHaveBeenCalledWith("no");
    const liar = storage({ a: false }, async () => {});
    expect(await removePostPictures(liar.tools, "x", log)).toMatchObject({ left: true });
  });
});

describe("typing the title before deleting", () => {
  it("takes the exact title only", () => {
    expect(isTitle("Soup day", "Soup day")).toBe(true);
    for (const typed of ["", " ", "soup day", "Soup", "Soup day!"])
      expect(isTitle(typed, "Soup day")).toBe(false);
  });
  it("does not ask for signs that nobody can see", () => {
    expect(isTitle("Soup day", " Soup\u00a0\n day\u200b ")).toBe(true);
    expect(titleToType("\u200b")).toBe("no title");
    expect(isTitle("no title", "")).toBe(true);
    expect(isTitle("", "")).toBe(false);
  });
});
