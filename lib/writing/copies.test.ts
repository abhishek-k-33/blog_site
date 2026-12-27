import { expect, test } from "vitest";
import { clearPost, copiesOf, copyKey, findCopies, forgetAccount, unsavedCopies, writeCopy } from "./copies";
import { EMPTY_DRAFT } from "./draft";

function fakeStore(room = Infinity) {
  const map = new Map<string, string>();
  return {
    map,
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (key: string) => map.get(key) ?? null,
    removeItem: (key: string) => void map.delete(key),
    setItem: (key: string, value: string) => {
      if (value.length > room) throw new DOMException("full", "QuotaExceededError");
      map.set(key, value);
    },
  };
}
const at = (version: number, exists = version > 0) => ({ version, exists, signedInAt: Date.now() });
const draft = (content: string) => ({ ...EMPTY_DRAFT, content });

test("a copy comes back only to its own account and post", () => {
  const store = fakeStore();
  writeCopy(store, copyKey("ann", "p1", "tab1"), at(3), draft("one"));
  writeCopy(store, copyKey("ann", "p1", "tab2"), at(3), draft("two"));
  writeCopy(store, copyKey("ann", "p2", "tab1"), at(0), draft("never saved"));
  const contents = (user: string, post: string | null) =>
    findCopies(store, user, post).map((copy) => copy.draft.content);
  expect(contents("ann", "p1").sort()).toEqual(["one", "two"]);
  expect(contents("ann", null)).toEqual(["never saved"]);
  expect(contents("bob", "p1")).toEqual([]);
  expect(contents("bob", null)).toEqual([]);
  expect(contents("an", null)).toEqual([]);
});

test("one tab removes only its own copy; clearing removes ours and nothing else", () => {
  const store = fakeStore();
  store.setItem("theme", "dark");
  writeCopy(store, copyKey("ann", "p1", "tab1"), at(1), draft("one"));
  writeCopy(store, copyKey("ann", "p1", "tab2"), at(1), draft("two"));
  writeCopy(store, copyKey("ann", "p2", "tab2"), at(1), draft("three"));
  writeCopy(store, copyKey("ann", "p1", "tab1"), at(2), null);
  expect(findCopies(store, "ann", "p1")).toHaveLength(1);
  clearPost(store, "ann", "p1");
  expect([...store.map.keys()]).toEqual(["theme", copyKey("ann", "p2", "tab2")]);
});

test("a copy of text that was saved after all is removed and not offered", () => {
  const store = fakeStore();
  writeCopy(store, copyKey("ann", "p1", "tab1"), at(3), draft("saved"));
  writeCopy(store, copyKey("ann", "p1", "tab2"), at(3), draft("lost"));
  const found = unsavedCopies(store, "ann", "p1", ({ content }) => content === "saved");
  expect(found.map((copy) => copy.draft.content)).toEqual(["lost"]);
  expect([...store.map.keys()]).toEqual([copyKey("ann", "p1", "tab2")]);
});

test("a full or broken store is no accident", () => {
  expect(writeCopy(fakeStore(10), copyKey("ann", "p1", "t"), at(1), draft("long"))).toBe(false);
  const store = fakeStore();
  store.setItem(copyKey("ann", "p1", "a"), "{not json");
  store.setItem(copyKey("ann", "p1", "b"), '{"exists":true,"version":1,"at":1,"draft":{"title":5}}');
  expect(findCopies(store, "ann", "p1")).toEqual([]);
});

test("an old post at version 0 is never offered as a new one", () => {
  const store = fakeStore();
  writeCopy(store, copyKey("ann", "old", "t"), at(0, true), draft("old post"));
  expect(findCopies(store, "ann", null)).toEqual([]);
  expect(findCopies(store, "ann", "old")).toMatchObject([{ exists: true, version: 0 }]);
});

test("signing out clears one account, and its open pages write nothing any more", () => {
  const store = fakeStore();
  const openBefore = { version: 1, exists: true, signedInAt: Date.now() };
  writeCopy(store, copyKey("ann", "p1", "t"), openBefore, draft("ann's"));
  writeCopy(store, copyKey("bob", "p2", "t"), openBefore, draft("bob's"));
  expect(copiesOf(store, "ann")).toHaveLength(1);
  forgetAccount(store, "ann");
  expect(copiesOf(store, "ann")).toEqual([]);
  expect(copiesOf(store, "bob")).toHaveLength(1);
  expect(writeCopy(store, copyKey("ann", "p1", "t"), openBefore, draft("late"))).toBe(false);
  expect(copiesOf(store, "ann")).toEqual([]);
  // Signed in again, which a save has proved.
  const again = { ...openBefore, signedInAt: Date.now() + 1 };
  expect(writeCopy(store, copyKey("ann", "p1", "t"), again, draft("new"))).toBe(true);
});
