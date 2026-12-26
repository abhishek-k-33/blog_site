import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createAutosave, PAUSE, RETRY, type SaveState } from "./autosave";
import { badTags, EMPTY_DRAFT, sameDraft, type Draft, type SaveAnswer } from "./draft";

const text = (content: string): Draft => ({ ...EMPTY_DRAFT, content });

/** The server's side of blog.save_post: a version, a text, and null when the version does not fit. */
function fakeServer(version = 0, draft = EMPTY_DRAFT) {
  const server = {
    version,
    draft,
    /** What was asked, in order. */
    asked: [] as string[],
    /** How the next requests go wrong: before the save, or after it. */
    next: [] as ("lost before" | "lost after" | SaveAnswer)[],
    atOnce: 0,
    most: 0,
    async send(sent: Draft, from: number): Promise<SaveAnswer> {
      server.asked.push(sent.content);
      server.most = Math.max(server.most, ++server.atOnce);
      const trouble = server.next.shift();
      await new Promise((resolve) => setTimeout(resolve, 200));
      server.atOnce--;
      if (trouble === "lost before") throw new Error("no network");
      if (typeof trouble === "object") return trouble;
      if (from !== server.version) {
        if (sameDraft(sent, server.draft)) return { status: "saved", version: server.version };
        const { version, draft } = server;
        return { status: "newer", version, draft, published: false, waiting: false, losesParts: false };
      }
      server.version++;
      server.draft = sent;
      if (trouble === "lost after") throw new Error("no answer");
      return { status: "saved", version: server.version };
    },
  };
  return server;
}

function start(server = fakeServer(), online = { now: true }, exists = server.version > 0) {
  let copy: Draft | null = null;
  const states: SaveState[] = [];
  const save = createAutosave({
    exists,
    version: server.version,
    saved: server.draft,
    send: server.send,
    onChange: (state) => states.push(state),
    keepCopy: (draft) => (copy = draft),
    isOnline: () => online.now,
  });
  return { save, server, states, online, copy: () => copy?.content ?? null };
}
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("autosave", () => {
  test("waits for a pause in typing, then saves once", async () => {
    const { save, server, copy } = start();
    for (const word of ["S", "So", "Sou", "Soup"]) {
      save.change(text(word));
      await wait(PAUSE - 100);
    }
    expect(server.asked).toEqual([]);
    expect(copy()).toBe("Soup");
    await wait(100 + 200);
    expect(server.asked).toEqual(["Soup"]);
    expect(save.state()).toMatchObject({ version: 1, clean: true, saving: false });
    expect(copy()).toBeNull();
  });

  test("never saves an untouched or emptied new page", async () => {
    const { save, server } = start();
    await wait(60_000);
    save.change(text("x"));
    save.change(EMPTY_DRAFT);
    await wait(60_000);
    expect(server.asked).toEqual([]);
    expect(await save.flush()).toBe(true);
    expect(server.asked).toEqual([]);
  });

  test("can be told to make an empty post, for its first picture", async () => {
    const { save, server } = start();
    const done = save.flush({ evenEmpty: true });
    await wait(200);
    expect(await done).toBe(true);
    expect(server.version).toBe(1);
  });

  test("one request at a time, and the newest text wins", async () => {
    const { save, server, copy } = start();
    save.change(text("one"));
    await wait(PAUSE + 50);
    save.change(text("two"));
    save.change(text("three"));
    await wait(150);
    expect(copy()).toBe("three");
    await wait(PAUSE + 200);
    expect(server.asked).toEqual(["one", "three"]);
    expect(server.draft.content).toBe("three");
    expect(server.most).toBe(1);
    expect(copy()).toBeNull();
  });

  test("a lost answer: the same text goes again and nobody is asked anything", async () => {
    const { save, server, copy } = start();
    server.next = ["lost after"];
    save.change(text("one"));
    await wait(PAUSE + 200);
    expect(save.state()).toMatchObject({ version: 0, failed: true, clean: false });
    save.change(text("one two"));
    expect(copy()).toBe("one two");
    await wait(RETRY[0] + 200);
    expect(save.state()).toMatchObject({ version: 1, failed: false, problem: null });
    await wait(PAUSE + 200);
    expect(server.asked).toEqual(["one", "one", "one two"]);
    expect(save.state()).toMatchObject({ version: 2, clean: true });
  });

  test("a request that never arrived is tried again, more and more slowly", async () => {
    const { save, server } = start();
    server.next = ["lost before", "lost before", "lost before", "lost before"];
    save.change(text("one"));
    await wait(PAUSE + 200);
    for (const pause of [...RETRY, RETRY.at(-1)!]) await wait(pause + 200);
    expect(server.asked).toHaveLength(5);
    expect(save.state()).toMatchObject({ version: 1, clean: true, failed: false });
  });

  test("going back to the saved text while an answer is missing still finds out", async () => {
    const { save, server } = start(fakeServer(3, text("old")));
    server.next = ["lost after"];
    save.change(text("new"));
    await wait(PAUSE + 200);
    save.change(text("old"));
    expect(save.state().clean).toBe(false);
    await wait(RETRY[0] + 200 + PAUSE + 200);
    expect(server.asked).toEqual(["new", "new", "old"]);
    expect(server.draft.content).toBe("old");
  });

  test("offline: waits, keeps a copy, and goes on when told", async () => {
    const { save, server, online, copy } = start();
    online.now = false;
    server.next = ["lost before"];
    save.change(text("one"));
    await wait(PAUSE + 200);
    save.change(text("one two"));
    await wait(10 * 60_000);
    expect(server.asked).toHaveLength(1);
    expect(copy()).toBe("one two");
    online.now = true;
    save.retry();
    await wait(200 + PAUSE + 200);
    expect(server.draft.content).toBe("one two");
    expect(copy()).toBeNull();
  });

  test("saved somewhere else: stops, sends nothing, keeps both texts", async () => {
    const { save, server, copy } = start(fakeServer(1, text("start")));
    server.version = 2;
    server.draft = text("other tab");
    save.change(text("mine"));
    await wait(PAUSE + 200);
    expect(save.state().problem).toMatchObject({ status: "newer", draft: { content: "other tab" } });
    save.change(text("mine and more"));
    save.retry();
    await wait(60_000);
    expect(await save.flush()).toBe(false);
    expect(server.asked).toEqual(["mine"]);
    expect(server.draft.content).toBe("other tab");
    expect(copy()).toBe("mine and more");
  });

  test("a lost answer and then somebody else's save is a real conflict", async () => {
    const { save, server } = start(fakeServer(1, text("start")));
    server.next = ["lost after"];
    save.change(text("mine"));
    await wait(PAUSE + 200);
    server.version++;
    server.draft = text("other tab");
    await wait(RETRY[0] + 200);
    expect(save.state().problem?.status).toBe("newer");
    expect(server.draft.content).toBe("other tab");
  });

  test("keep mine: goes over the newer text, but not over one that is newer still", async () => {
    const { save, server } = start(fakeServer(1, text("start")));
    server.version = 2;
    server.draft = text("second");
    save.change(text("mine"));
    await wait(PAUSE + 200);
    server.version = 3;
    server.draft = text("third");
    save.keepMine();
    await wait(200);
    expect(save.state().problem).toMatchObject({ status: "newer", version: 3 });
    save.keepMine();
    await wait(200);
    expect(server.draft.content).toBe("mine");
    expect(save.state()).toMatchObject({ version: 4, clean: true, problem: null });
  });

  test("load the newer one: nothing is sent, and typing goes on from there", async () => {
    const { save, server, copy } = start(fakeServer(1, text("start")));
    server.version = 2;
    server.draft = text("second");
    save.change(text("mine"));
    await wait(PAUSE + 200);
    save.reset(2, text("second"));
    expect(copy()).toBeNull();
    await wait(60_000);
    expect(server.asked).toEqual(["mine"]);
    save.change(text("second and more"));
    await wait(PAUSE + 200);
    expect(server).toMatchObject({ version: 3, draft: { content: "second and more" } });
  });

  test("text typed while a replaced text is still on its way is saved too", async () => {
    const { save, server } = start(fakeServer(1, text("start")));
    server.next = [{ status: "failed" }];
    save.change(text("a"));
    await wait(PAUSE + 50);
    save.reset(1, text("start"));
    save.change(text("b"));
    await wait(200 + PAUSE + 200);
    expect(server.draft.content).toBe("b");
  });

  test("signed out: waits for the person, keeps the copy, then goes on", async () => {
    const { save, server, copy } = start(fakeServer(1, text("start")));
    server.next = [{ status: "signed-out" }];
    save.change(text("mine"));
    await wait(PAUSE + 200);
    save.change(text("mine too"));
    await wait(60_000);
    expect(server.asked).toHaveLength(1);
    expect(copy()).toBe("mine too");
    save.retry();
    await wait(200);
    expect(save.state()).toMatchObject({ clean: true, problem: null });
    expect(server.draft.content).toBe("mine too");
  });

  test("too long: the next change is tried again", async () => {
    const { save, server } = start();
    server.next = [{ status: "refused", message: "The title is 3 characters too long." }];
    save.change(text("long"));
    await wait(PAUSE + 200);
    expect(save.state().problem?.status).toBe("refused");
    save.change(text("short"));
    await wait(PAUSE + 200);
    expect(server.draft.content).toBe("short");
  });

  test("deleted somewhere else: the text can start over as a new post", async () => {
    const { save, server, copy } = start(fakeServer(4, text("start")));
    server.next = [{ status: "gone" }];
    save.change(text("mine"));
    await wait(PAUSE + 200);
    save.retry();
    await wait(60_000);
    expect(server.asked).toHaveLength(1);
    expect(copy()).toBe("mine");
    server.version = 0;
    save.startOver(EMPTY_DRAFT);
    await wait(200);
    expect(save.state()).toMatchObject({ version: 1, clean: true, problem: null });
    expect(server.draft.content).toBe("mine");
  });

  test("flush sends what is on its way and what came after it", async () => {
    const { save, server } = start();
    save.change(text("one"));
    await wait(PAUSE + 50);
    save.change(text("two"));
    const done = save.flush();
    await wait(400);
    expect(await done).toBe(true);
    expect(server.asked).toEqual(["one", "two"]);
  });

  test("flush says no when it could not save", async () => {
    const { save, server } = start();
    server.next = ["lost before"];
    save.change(text("one"));
    const done = save.flush();
    await wait(200);
    expect(await done).toBe(false);
  });
});

test("the same text, whatever the order and case of its tags", () => {
  const a = { ...text("x"), tags: ["Soup", "Kitchen"] };
  expect(sameDraft(a, { ...a, tags: ["kitchen", "soup"] })).toBe(true);
  expect(sameDraft(a, { ...a, tags: ["Soup"] })).toBe(false);
  expect(sameDraft(a, { ...a, coverAlt: "no cover, so it does not matter" })).toBe(true);
});

describe("check, after publishing had no good answer", () => {
  test("a text that the server has stays saved", async () => {
    const server = fakeServer(1, text("a"));
    const { save } = start(server);
    server.version = 2; // published: one version further, the same text
    const checked = save.check();
    await wait(200);
    await checked;
    expect(save.state()).toMatchObject({ version: 2, clean: true, problem: null });
  });

  test("somebody else's text is a conflict, and no network is not", async () => {
    const server = fakeServer(1, text("a"));
    const { save } = start(server);
    server.next.push("lost before");
    let checked = save.check();
    await wait(200);
    await checked;
    expect(save.state()).toMatchObject({ failed: true, problem: null });
    server.version = 2;
    server.draft = text("b");
    checked = save.check();
    await wait(200);
    await checked;
    expect(save.state().problem?.status).toBe("newer");
  });
});

describe("a post of the old site, on the server at version 0", () => {
  test("is not saved when nothing changed, not even for a preview", async () => {
    const { save, server } = start(fakeServer(0, text("old")), { now: true }, true);
    expect(save.state()).toMatchObject({ exists: true, clean: true });
    const done = save.flush({ evenEmpty: true });
    await wait(200);
    expect(await done).toBe(true);
    expect(server.asked).toEqual([]);
  });
});

describe("a text that the server refuses", () => {
  const refused: SaveAnswer = { status: "refused", message: "no" };

  test("is not sent again before newer text, also after a try without an answer", async () => {
    const { save, server } = start(fakeServer(1, text("start")));
    server.next = ["lost before", refused];
    save.change(text("bad"));
    await wait(PAUSE + 200);
    save.change(text("good"));
    await wait(RETRY[0] + 200 + PAUSE + 200);
    expect(server.asked).toEqual(["bad", "bad", "good"]);
    expect(save.state()).toMatchObject({ clean: true, problem: null });
  });

  test("does not hold back what was typed while it was on its way", async () => {
    const { save, server } = start(fakeServer(1, text("start")));
    server.next = [refused];
    save.change(text("bad"));
    await wait(PAUSE + 50);
    save.change(text("good"));
    await wait(200 + PAUSE + 200);
    expect(server.draft.content).toBe("good");
    expect(save.state().problem).toBeNull();
  });
});

test("too many or too long tags get a sentence", () => {
  const tags = Array.from({ length: 11 }, (_, i) => `tag ${i}`);
  expect(badTags(tags.slice(1))).toBeNull();
  expect(badTags(tags)).toContain("Remove 1 of them");
  expect(badTags(["x".repeat(41)])).toContain("at most 40 characters");
});
