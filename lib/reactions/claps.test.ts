import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createClaps, PAUSE, RETRY, type Batch, type ClapAnswer, type ClapState } from "./claps";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** The rule of blog.add_claps(): each batch counts once, and nobody gets above 50. */
function createServer(mine = 0) {
  const seen = new Set<string>();
  return {
    mine,
    add({ batch, amount }: Batch) {
      if (!seen.has(batch)) this.mine = Math.min(50, this.mine + amount);
      seen.add(batch);
      return this.mine;
    },
  };
}

/** One tab, the server, and a network that can fail. */
function setup({ mine = 0, others = 5, server = createServer(mine) } = {}) {
  const requests: Batch[] = [];
  let trouble: "none" | "answer-lost" | "never-arrives" | ClapAnswer = "none";
  const states: ClapState[] = [];
  const done = vi.fn();
  const claps = createClaps({
    mine,
    total: mine + others,
    onChange: (state) => states.push(state),
    onDone: done,
    send: async (batch) => {
      requests.push({ ...batch });
      if (trouble === "never-arrives") throw new Error("offline");
      if (typeof trouble === "object") return trouble;
      const mine = server.add(batch);
      if (trouble === "answer-lost") throw new Error("lost");
      return { status: "done", mine, total: mine + others };
    },
  });
  const press = (times: number) => Array.from({ length: times }, () => claps.press());
  const amounts = () => requests.map(({ amount }) => amount);
  const network = (now: typeof trouble) => (trouble = now);
  return { claps, server, requests, amounts, press, states, done, network };
}

test("quick presses go in one request, and show at once", async () => {
  const { claps, server, amounts, press, done } = setup();
  press(7);
  expect(claps.state()).toMatchObject({ mine: 7, total: 12, settled: false });
  await vi.advanceTimersByTimeAsync(PAUSE);
  expect(amounts()).toEqual([7]);
  expect(server.mine).toBe(7);
  expect(claps.state()).toMatchObject({ mine: 7, total: 12, settled: true });
  expect(done).toHaveBeenCalledTimes(1);
});

test("never more than 50, and the presses after that send nothing", async () => {
  const { claps, server, press } = setup({ mine: 48 });
  expect(press(4)).toEqual([true, true, false, false]);
  await vi.advanceTimersByTimeAsync(PAUSE);
  expect(server.mine).toBe(50);
  expect(claps.press()).toBe(false);
  expect(claps.state()).toMatchObject({ mine: 50, total: 55 });
});

test("a lost answer: the same batch goes again, without the presses made since", async () => {
  const { claps, server, requests, amounts, press, network } = setup();
  network("answer-lost");
  press(3);
  await vi.advanceTimersByTimeAsync(PAUSE);
  press(2);
  network("none");
  await vi.advanceTimersByTimeAsync(RETRY[0] + PAUSE);
  expect(amounts()).toEqual([3, 3, 2]);
  expect(requests[1]).toEqual(requests[0]);
  expect(requests[2].batch).not.toBe(requests[0].batch);
  expect(server.mine).toBe(5);
  expect(claps.state()).toMatchObject({ mine: 5, settled: true });
});

test("a request that never arrived is sent again and counted", async () => {
  const { server, amounts, press, network } = setup();
  network("never-arrives");
  press(3);
  await vi.advanceTimersByTimeAsync(PAUSE + RETRY[0]);
  network("none");
  await vi.advanceTimersByTimeAsync(RETRY[1]);
  expect(amounts()).toEqual([3, 3, 3]);
  expect(server.mine).toBe(3);
});

for (const trouble of ["answer-lost", "never-arrives"] as const) {
  test(`claps in a second tab meanwhile (${trouble}): nothing lost, nothing double`, async () => {
    const first = setup();
    const second = setup({ server: first.server });
    first.network(trouble);
    first.press(3);
    await vi.advanceTimersByTimeAsync(PAUSE);
    second.press(4);
    await vi.advanceTimersByTimeAsync(PAUSE);
    first.network("none");
    await vi.advanceTimersByTimeAsync(RETRY[0]);
    expect(first.server.mine).toBe(7);
    expect(first.claps.state()).toMatchObject({ mine: 7, total: 12, settled: true });
  });
}

test("after some tries it gives up, says so, and shows what the server has", async () => {
  const { claps, press, network, done } = setup({ mine: 2 });
  network("never-arrives");
  press(3);
  await vi.advanceTimersByTimeAsync(PAUSE + RETRY.reduce((a, b) => a + b));
  expect(claps.state()).toEqual({ mine: 2, total: 7, problem: "failed", settled: true });
  expect(done).not.toHaveBeenCalled();
  network("none");
  press(1);
  expect(claps.state().problem).toBeNull();
  await vi.advanceTimersByTimeAsync(PAUSE);
  expect(claps.state()).toMatchObject({ mine: 3, problem: null });
});

test("leaving the page sends everything at once, also what is waiting for a new try", async () => {
  const { claps, server, amounts, press, network } = setup();
  network("answer-lost");
  press(3);
  await vi.advanceTimersByTimeAsync(PAUSE);
  network("none");
  press(2);
  claps.leave();
  await vi.advanceTimersByTimeAsync(0);
  expect(amounts()).toEqual([3, 3, 2]);
  expect(server.mine).toBe(5);
  claps.leave();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(amounts()).toHaveLength(3);
});

test("requests and answers that overtake each other, with one lost on the way", async () => {
  const server = createServer();
  /** Requests on their way. Each arrives, and is answered, when the test says so. */
  const way: { batch: Batch; answer: (answer: ClapAnswer) => void; lose: () => void }[] = [];
  const done = vi.fn();
  const claps = createClaps({
    mine: 0,
    total: 0,
    onChange: () => {},
    onDone: done,
    send: (batch) =>
      new Promise((answer, reject) => way.push({ batch, answer, lose: () => reject(new Error("lost")) })),
  });
  const press = (times: number) => Array.from({ length: times }, () => claps.press());
  const say = (mine: number): ClapAnswer => ({ status: "done", mine, total: mine });
  const soon = () => vi.advanceTimersByTimeAsync(0);

  press(3);
  await vi.advanceTimersByTimeAsync(PAUSE);
  press(2);
  claps.leave(); // and then somebody comes back to the page
  press(4);
  claps.leave();
  expect(way.map(({ batch }) => batch.amount)).toEqual([3, 2, 4]);

  // The last arrives first. The answers come in yet another order, and one gets lost.
  const four = server.add(way[2].batch);
  const three = server.add(way[0].batch);
  const two = server.add(way[1].batch);
  way[1].answer(say(two));
  await soon();
  way[0].lose();
  await soon();
  way[2].answer(say(four));
  await soon();
  expect([four, three, two]).toEqual([4, 7, 9]);
  expect(claps.state().settled).toBe(false);

  await vi.advanceTimersByTimeAsync(RETRY[0]);
  expect(way[3].batch).toEqual(way[0].batch);
  way[3].answer(say(server.add(way[3].batch)));
  await soon();
  expect(server.mine).toBe(9);
  expect(claps.state()).toEqual({ mine: 9, total: 9, problem: null, settled: true });
  expect(done).toHaveBeenCalledTimes(1);
});

test("an older answer that comes last does not take back newer numbers", async () => {
  const answers: ((answer: ClapAnswer) => void)[] = [];
  const claps = createClaps({
    mine: 0,
    total: 0,
    onChange: () => {},
    send: () => new Promise((answer) => answers.push(answer)),
  });
  for (let i = 0; i < 2; i++) {
    claps.press();
    claps.leave();
  }
  answers[1]({ status: "done", mine: 2, total: 6 });
  await vi.advanceTimersByTimeAsync(0);
  answers[0]({ status: "done", mine: 1, total: 5 });
  await vi.advanceTimersByTimeAsync(0);
  expect(claps.state()).toEqual({ mine: 2, total: 6, problem: null, settled: true });
});

test("several batches that fail together do not use up each other's tries", async () => {
  const { claps, server, press, network } = setup();
  network("never-arrives");
  for (const amount of [1, 2, 3]) {
    press(amount);
    claps.leave();
    await vi.advanceTimersByTimeAsync(0);
  }
  network("none");
  await vi.advanceTimersByTimeAsync(100_000);
  expect(claps.state()).toMatchObject({ mine: 6, problem: null, settled: true });
  expect(server.mine).toBe(6);
});

test("the server says no: the claps go off the screen", async () => {
  const { claps, press, network } = setup({ mine: 1 });
  network({ status: "signed-out" });
  press(4);
  await vi.advanceTimersByTimeAsync(PAUSE);
  expect(claps.state()).toEqual({ mine: 1, total: 6, problem: "signed-out", settled: true });
});

test("claps from another tab are added, and an old page changes nothing", async () => {
  const { claps, server, press } = setup();
  server.mine = 4;
  press(2);
  claps.sync(4, 9);
  await vi.advanceTimersByTimeAsync(PAUSE);
  expect(claps.state()).toMatchObject({ mine: 6, total: 11 });
  claps.sync(0, 5);
  expect(claps.state()).toMatchObject({ mine: 6, total: 11 });
  claps.sync(8, 20);
  expect(claps.state()).toMatchObject({ mine: 8, total: 20 });
});
