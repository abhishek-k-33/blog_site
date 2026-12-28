import { expect, it } from "vitest";
import { removeAccount, removePictures, type AccountTools } from "./remove";

/** An account with pictures, and steps that can fail. `steps` is what happened, in order. */
function account(pictures: string[], change: Partial<AccountTools> = {}) {
  const state = { pictures: [...pictures], login: true, steps: [] as string[], notes: [] as string[] };
  const tools: AccountTools = {
    loginExists: async () => state.login,
    nextPictures: async () => state.pictures.slice(0, 250),
    removeFiles: async (names) => {
      state.steps.push(`${names.length} files`);
      state.pictures = state.pictures.filter((name) => !names.includes(name));
    },
    removeLogin: async () => {
      state.steps.push("login");
      state.login = false;
    },
    ...change,
  };
  return { state, tools, run: () => removeAccount(tools, "id", (what) => state.notes.push(what)) };
}
const many = (count: number) => Array.from({ length: count }, (_, i) => `p${i}`);
const fail = (what: string) => async () => {
  throw new Error(what);
};

it("removes every picture, a hundred at a time, and then the login", async () => {
  const { state, run } = account(many(320));
  expect(await run()).toBe("done");
  expect(state.steps).toEqual(["100 files", "100 files", "50 files", "70 files", "login"]);
  expect(state.pictures).toEqual([]);
});

it("removes a picture that arrived while the login was deleted", async () => {
  const { state, tools, run } = account([]);
  tools.removeLogin = async () => {
    state.login = false;
    state.pictures.push("late");
  };
  expect(await run()).toBe("done");
  expect(state.pictures).toEqual([]);
});

it("changes nothing when it cannot even look", async () => {
  for (const change of [{ loginExists: fail("bad key") }, { nextPictures: fail("no list") }]) {
    const { state, run } = account(many(3), change);
    expect(await run()).toBe("nothing");
    expect(state.steps).toEqual([]);
    expect(state.notes).toHaveLength(1);
  }
});

it("keeps the login when a picture cannot be removed, and a second try finishes", async () => {
  const { state, tools, run } = account(many(150));
  const works = tools.removeFiles;
  let calls = 0;
  tools.removeFiles = (names) => (++calls === 2 ? fail("disk")() : works(names));
  expect(await run()).toBe("partly");
  expect([state.login, state.pictures.length]).toEqual([true, 50]);
  expect(await run()).toBe("done");
  expect([state.login, state.pictures.length]).toEqual([false, 0]);
});

it("does not go round for ever when files say they are gone but stay", async () => {
  const { tools, run } = account(many(2), { removeFiles: async () => {} });
  await expect(removePictures(tools, "id")).rejects.toThrow("still there");
  expect(await run()).toBe("partly");
});

it("tells apart: not deleted, deleted with a lost answer, and not known", async () => {
  expect(await account([], { removeLogin: fail("no") }).run()).toBe("nothing");
  expect(await account(many(1), { removeLogin: fail("no") }).run()).toBe("partly");

  const lost = account([]);
  lost.tools.removeLogin = async () => {
    lost.state.login = false;
    throw new Error("no answer");
  };
  expect(await lost.run()).toBe("done");

  const dark = account([]);
  dark.tools.removeLogin = async () => {
    dark.tools.loginExists = fail("no answer");
    throw new Error("no answer");
  };
  expect(await dark.run()).toBe("unknown");
});

it("says when the account is gone but pictures are left", async () => {
  const { state, tools, run } = account([]);
  tools.removeLogin = async () => {
    state.login = false;
    tools.nextPictures = fail("no list");
  };
  expect(await run()).toBe("pictures-left");
  expect(state.notes).toEqual(["no list"]);
});

it("still looks for pictures when the login is gone already", async () => {
  const { state, run } = account(many(1));
  state.login = false;
  expect(await run()).toBe("done");
  expect(state.pictures).toEqual([]);
});
