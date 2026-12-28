import { expect, it } from "vitest";
import { whatGoes, whatStays, type Summary } from "./words";

const NONE: Summary = {
  posts: 0,
  movedPosts: 0,
  drafts: 0,
  otherComments: 0,
  oldPosts: 0,
  comments: 0,
  keptReplies: 0,
  claps: 0,
  saved: 0,
  follows: 0,
  pictures: 0,
};

it("lists only what is there", () => {
  expect(whatGoes(NONE)).toEqual([]);
  expect(whatStays(NONE)).toEqual([]);
  expect(whatGoes({ ...NONE, drafts: 1 })).toEqual(["1 draft"]);
});

it("counts everything that goes, with the right words for one and many", () => {
  const all = { ...NONE, posts: 12, drafts: 1, otherComments: 1, comments: 2, pictures: 1 };
  expect(whatGoes({ ...all, claps: 1, saved: 2, follows: 3 })).toEqual([
    "12 posts and 1 draft, with 1 comment by other people",
    "2 comments you wrote",
    "1 picture",
    "1 post you clapped for, 2 saved posts and 3 follows (you or them)",
  ]);
});

it("says how many posts from the first site go too", () => {
  expect(whatGoes({ ...NONE, posts: 3, movedPosts: 2 })[1]).toBe(
    "2 of these posts are from the first version of this site",
  );
  expect(whatGoes({ ...NONE, posts: 1, movedPosts: 1 })[1]).toMatch(/^1 of these posts is/);
});

it("says that old posts and replies by others stay", () => {
  expect(whatStays({ ...NONE, oldPosts: 1 })[0]).toMatch(/^1 old post stays, with its pictures/);
  const both = whatStays({ ...NONE, oldPosts: 3, keptReplies: 2 });
  expect(both[0]).toMatch(/^3 old posts stay, with their pictures/);
  expect(both[1]).toMatch(/^2 replies that other people wrote/);
});
