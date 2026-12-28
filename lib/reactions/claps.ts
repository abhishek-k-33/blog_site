/**
 * Collects quick claps into few requests. It knows nothing about pages or the network, so
 * every race can be tested (claps.test.ts).
 *
 * The rules:
 * - Claps are sent after a short pause, one batch at a time. When the page is left,
 *   everything goes at once.
 * - A batch without an answer may have been counted or not. It is sent again with the same
 *   id and the same amount, and the database counts each id once.
 * - The number on the screen is what the server said, plus the claps that are on their way.
 */

export const MAX_CLAPS = 50;
export const PAUSE = 600;
export const RETRY = [2_000, 6_000, 15_000];

export type ClapAnswer =
  /** `total` is missing when only the counting of all claps failed. */
  | { status: "done"; mine: number; total: number | null }
  | { status: "gone" }
  | { status: "signed-out" }
  | { status: "other-person" }
  | { status: "paused" }
  /** Nobody knows whether it was counted. */
  | { status: "failed" };
export type ClapProblem = Exclude<ClapAnswer["status"], "done">;

/** Claps that travel together. Nothing in it changes until it is answered. */
export type Batch = { readonly batch: string; readonly amount: number };
export type ClapState = {
  mine: number;
  total: number;
  problem: ClapProblem | null;
  /** The server has everything. */
  settled: boolean;
};

type Options = {
  mine: number;
  total: number;
  send: (batch: Batch) => Promise<ClapAnswer>;
  onChange: (state: ClapState) => void;
  /** The server has counted everything. */
  onDone?: () => void;
};

const sum = (batches: Iterable<Batch>) => [...batches].reduce((all, { amount }) => all + amount, 0);

export function createClaps({ mine, total, send, onChange, onDone }: Options) {
  /** What the server said last. */
  let sure = { mine, total };
  /** Pressed, but not sent. */
  let waiting = 0;
  /** Sent, no answer yet. */
  const flying = new Set<Batch>();
  /** The answer never came. */
  let again: Batch[] = [];
  /** How often a batch was sent without an answer. */
  const tries = new Map<Batch, number>();
  let problem: ClapProblem | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const open = () => waiting + sum(flying) + sum(again);
  const state = (): ClapState => {
    const now = Math.min(MAX_CLAPS, sure.mine + open());
    return { mine: now, total: sure.total + now - sure.mine, problem, settled: open() === 0 };
  };

  function next() {
    clearTimeout(timer);
    if (flying.size > 0 || open() === 0) return;
    const delay = again.length > 0 ? RETRY[tries.get(again[0])! - 1] : PAUSE;
    timer = setTimeout(() => {
      const batch = again.shift() ?? takeWaiting();
      if (batch) void deliver(batch);
    }, delay);
  }

  function takeWaiting(): Batch | null {
    if (waiting === 0) return null;
    const batch = { batch: crypto.randomUUID(), amount: waiting };
    waiting = 0;
    return batch;
  }

  async function deliver(batch: Batch) {
    flying.add(batch);
    const answer = await send(batch).catch((): ClapAnswer => ({ status: "failed" }));
    flying.delete(batch);

    const tried = (tries.get(batch) ?? 0) + 1;
    if (answer.status === "done") {
      // Answers can overtake each other. The highest number is the newest.
      const gained = Math.max(0, answer.mine - sure.mine);
      const newest = gained > 0 || answer.mine === sure.mine;
      sure = {
        mine: sure.mine + gained,
        total: newest && answer.total !== null ? answer.total : sure.total + gained,
      };
      tries.delete(batch);
    } else if (answer.status === "failed" && tried <= RETRY.length) {
      again.push(batch);
      tries.set(batch, tried);
    } else {
      // The claps that did not arrive go off the screen again.
      waiting = 0;
      again = [];
      tries.clear();
      problem = answer.status;
    }
    next();
    onChange(state());
    if (open() === 0 && !problem) onDone?.();
  }

  return {
    state,

    /** False when this person has given all their claps. */
    press(): boolean {
      if (state().mine >= MAX_CLAPS) return false;
      waiting++;
      problem = null;
      if (again.length === 0) next();
      onChange(state());
      return true;
    },

    /** The page is being left: do not wait for anything. */
    leave() {
      clearTimeout(timer);
      const batches = again;
      again = [];
      const last = takeWaiting();
      if (last) batches.push(last);
      for (const batch of batches) void deliver(batch);
    },

    /** The page has newer numbers. Older ones, from the browser's memory, change nothing. */
    sync(mine: number, total: number) {
      if (open() > 0 || mine < sure.mine) return;
      sure = { mine, total };
      onChange(state());
    },
  };
}
