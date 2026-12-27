import { expect, test } from "vitest";
import type { SaveState } from "./autosave";
import { newsOf, statusOf } from "./status";

const saved: SaveState = {
  exists: true,
  version: 1,
  clean: true,
  saving: false,
  failed: false,
  problem: null,
};
const fresh = { ...saved, exists: false, version: 0 };
const dirty = { ...saved, clean: false };
const failed = { ...dirty, failed: true };
const signedOut: SaveState = { ...dirty, problem: { status: "signed-out" } };

const draft = { published: false, waiting: false };
const open = { published: true, waiting: false };

test("the bar says where the text is", () => {
  expect(statusOf(null, draft)).toBe("");
  expect(statusOf(fresh, draft)).toBe("");
  expect(statusOf(dirty, draft)).toBe("Saving");
  expect(statusOf(failed, draft)).toBe("Not saved.");
  expect(statusOf(signedOut, open)).toBe("Not saved.");
  expect(statusOf(saved, draft)).toBe("Draft saved");
  expect(statusOf(saved, open)).toBe("");
  expect(statusOf(saved, { published: true, waiting: true })).toBe("Changes saved, not public yet");
});

test("screen readers hear the first save, trouble and its end, and not every save", () => {
  expect(newsOf(null, saved)).toBe("Saved");
  expect(newsOf(fresh, dirty)).toBeNull();
  expect(newsOf(fresh, saved)).toBe("Saved");
  expect(newsOf(saved, dirty)).toBeNull();
  expect(newsOf(dirty, saved)).toBeNull();
  expect(newsOf(dirty, failed)).toBe("Not saved. We try again by ourselves.");
  expect(newsOf(failed, failed)).toBeNull();
  expect(newsOf(failed, saved)).toBe("Saved");
  // The notice speaks for itself, but its end is news.
  expect(newsOf(dirty, signedOut)).toBeNull();
  expect(newsOf(signedOut, saved)).toBe("Saved");
});
