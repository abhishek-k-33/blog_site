import { expect, test } from "vitest";
import { clearPost, copiesOf, findCopies, forgetAccount } from "../writing/copies";
import { countNotes, findNote, noteKey, writeNote } from "./notes";

function fakeStore() {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (key: string) => map.get(key) ?? null,
    removeItem: (key: string) => void map.delete(key),
    setItem: (key: string, value: string) => void map.set(key, value),
  };
}

test("a note comes back with its id, only to its account, post and form", () => {
  const store = fakeStore();
  writeNote(store, noteKey("ann", "p1", "new", "c1"), Date.now(), "hello");
  expect(findNote(store, "ann", "p1", "new")).toMatchObject({ id: "c1", text: "hello" });
  expect(findNote(store, "bob", "p1", "new")).toBeNull();
  expect(findNote(store, "ann", "p2", "new")).toBeNull();
  expect(findNote(store, "ann", "p1", "reply-x")).toBeNull();
  writeNote(store, noteKey("ann", "p1", "new", "c1"), Date.now(), "  ");
  expect(findNote(store, "ann", "p1", "new")).toBeNull();
});

test("notes are no safety copies of posts, but leave with them", () => {
  const store = fakeStore();
  const write = (post: string) =>
    writeNote(store, noteKey("ann", post, "edit-c", "c"), Date.now() + 1000, "text");
  write("p1");
  write("p2");
  expect(findCopies(store, "ann", null)).toEqual([]);
  expect(copiesOf(store, "ann")).toEqual([]);
  expect(countNotes(store, "ann")).toBe(2);
  clearPost(store, "ann", "p1");
  expect(countNotes(store, "ann")).toBe(1);
  forgetAccount(store, "ann");
  expect(countNotes(store, "ann")).toBe(0);
  // A page that is still open after the sign-out leaves nothing behind.
  expect(writeNote(store, noteKey("ann", "p1", "new", "c"), Date.now() - 1000, "late")).toBe(false);
  expect(countNotes(store, "ann")).toBe(0);
});
