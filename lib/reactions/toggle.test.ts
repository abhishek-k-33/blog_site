import { expect, test } from "vitest";
import { createToggle, NO_ANSWER, type Toggled } from "./toggle";

function setup(on = false) {
  const asked: boolean[] = [];
  const answers: ((answer: Toggled | Error) => void)[] = [];
  let last = { on, problem: null as unknown, busy: false };
  const toggle = createToggle({
    on,
    onChange: (state) => (last = state),
    send: (on) => {
      asked.push(on);
      return new Promise((resolve, reject) =>
        answers.push((answer) => (answer instanceof Error ? reject(answer) : resolve(answer))),
      );
    },
  });
  const answer = async (value: Toggled | Error) => {
    answers.shift()!(value);
    await new Promise((done) => setTimeout(done));
  };
  return { toggle, asked, answer, state: () => last };
}

test("changes at once, and the answers arrive in order", async () => {
  const { toggle, asked, answer, state } = setup();
  toggle.press();
  expect(state()).toEqual({ on: true, problem: null, busy: true });
  toggle.press();
  expect(asked).toEqual([true]);
  await answer({ on: true });
  expect(asked).toEqual([true, false]);
  await answer({ on: false });
  expect(state()).toEqual({ on: false, problem: null, busy: false });
});

test("three presses need one request", async () => {
  const { toggle, asked, answer, state } = setup();
  for (let i = 0; i < 3; i++) toggle.press();
  await answer({ on: true });
  expect(asked).toEqual([true]);
  expect(state()).toMatchObject({ on: true, busy: false });
});

test("goes back when the server says no or does not answer", async () => {
  const { toggle, answer, state } = setup();
  toggle.press();
  await answer({ problem: "No." });
  expect(state()).toEqual({ on: false, problem: { problem: "No." }, busy: false });
  toggle.press();
  expect(state().problem).toBeNull();
  await answer(new Error("offline"));
  expect(state()).toEqual({ on: false, problem: NO_ANSWER, busy: false });
});

test("takes the news of another tab, but not in the middle of a press", async () => {
  const { toggle, answer, state } = setup();
  toggle.sync(true);
  expect(state().on).toBe(true);
  toggle.press();
  toggle.sync(true);
  expect(state().on).toBe(false);
  await answer({ on: false });
  expect(state().on).toBe(false);
});
