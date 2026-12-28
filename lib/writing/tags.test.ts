import { expect, test } from "vitest";
import { addTags } from "./tags";

test("adds clean tags, each once whatever its case", () => {
  expect(addTags([], "  #Soup ")).toEqual({ tags: ["Soup"], problem: null });
  expect(addTags(["Soup"], "soup, Kitchen,, slow\tfood\n")).toEqual({
    tags: ["Soup", "Kitchen", "slow food"],
    problem: null,
  });
  expect(addTags(["Soup"], " , # ")).toEqual({ tags: ["Soup"], problem: null });
});

test("at most 40 characters, counted like the database does", () => {
  expect(addTags([], "🍲".repeat(40)).problem).toBeNull();
  expect(addTags(["a"], "x".repeat(41))).toEqual({
    tags: ["a"],
    problem: "A tag can have at most 40 characters.",
  });
});

test("at most 10 tags, and one that is already there is no problem", () => {
  const ten = Array.from({ length: 10 }, (_, i) => `tag ${i}`);
  expect(addTags(ten, "more")).toEqual({ tags: ten, problem: "A post can have at most 10 tags." });
  expect(addTags(ten, "TAG 3").problem).toBeNull();
});
