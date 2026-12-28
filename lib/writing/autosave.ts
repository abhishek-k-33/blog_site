import { sameDraft, type Draft, type SaveAnswer } from "./draft";

/**
 * Decides when to save and what to do with each answer. It knows nothing about pages or
 * the network, so every race can be tested (autosave.test.ts).
 *
 * The rules:
 * - One request at a time. When it is back, the newest text goes next.
 * - A request without an answer may have been saved or not. The same text is then sent
 *   again before anything newer. The server says "saved" when it already has that text, so
 *   our own lost save never looks like somebody else's.
 * - When somebody else saved in the meantime, nothing is sent until the person has chosen.
 */

export type Problem = Exclude<SaveAnswer, { status: "saved" | "failed" }>;

export type SaveState = {
  /** The post is on the server. Not the same as "version above 0": posts of the old site start at 0. */
  exists: boolean;
  version: number;
  /** The text on the screen is what the server has. */
  clean: boolean;
  saving: boolean;
  /** The last try had no answer. It is tried again by itself. */
  failed: boolean;
  /** Something the person has to do first. */
  problem: Problem | null;
};

type Options = {
  exists: boolean;
  version: number;
  saved: Draft;
  send: (draft: Draft, version: number) => Promise<SaveAnswer>;
  onChange: (state: SaveState) => void;
  /** Called with text that is not saved yet, and with null once the server has everything. */
  keepCopy: (draft: Draft | null, state: SaveState) => void;
  isOnline?: () => boolean;
};

export const PAUSE = 1500;
export const RETRY = [3_000, 10_000, 30_000];

export function createAutosave(options: Options) {
  const { saved, send, onChange, keepCopy, isOnline = () => true } = options;
  let { exists, version } = options;
  let latest = saved;
  let confirmed = saved;
  /** Sent, but the answer never came. */
  let unsure: Draft | null = null;
  let running: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let tries = 0;
  let failed = false;
  let problem: Problem | null = null;
  let stopped = false;
  /** Goes up when the text is replaced as a whole, so an older answer cannot change anything. */
  let round = 0;

  const clean = () => exists && !unsure && sameDraft(latest, confirmed);
  /** A new page that nobody has written on is not worth a draft. */
  const untouched = () => !exists && !unsure && sameDraft(latest, confirmed);
  const state = (): SaveState => ({
    exists,
    version,
    clean: clean() || untouched(),
    saving: running !== null,
    failed,
    problem,
  });
  const tell = () => {
    if (!stopped) onChange(state());
  };
  const copy = () => {
    if (!stopped) keepCopy(state().clean ? null : latest, state());
  };

  function schedule(delay: number) {
    clearTimeout(timer);
    if (!problem && !stopped) timer = setTimeout(() => void run(), delay);
  }

  function run(): Promise<void> {
    clearTimeout(timer);
    running ??= once().finally(() => {
      running = null;
      if (!state().clean && !failed) schedule(PAUSE);
      copy();
      tell();
    });
    return running;
  }

  async function once() {
    const mine = round;
    const draft = unsure ?? latest;
    // Before the first await: `running` is set only after this function gave way.
    queueMicrotask(tell);
    const answer = await send(draft, version).catch((): SaveAnswer => ({ status: "failed" }));
    if (mine !== round) return;

    if (answer.status === "saved") {
      exists = true;
      version = answer.version;
      confirmed = draft;
      unsure = null;
      failed = false;
      tries = 0;
    } else if (answer.status === "failed") {
      unsure = draft;
      failed = true;
      // Offline: online() goes on as soon as there is a network again.
      if (isOnline()) schedule(RETRY[Math.min(tries, RETRY.length - 1)]);
      tries++;
    } else {
      failed = false;
      // These two surely mean "not written". After the others an earlier, unanswered try may have got through.
      if (answer.status === "newer" || answer.status === "refused") unsure = null;
      if (answer.status === "newer") exists = true;
      // About an older text than the one on the screen: that one goes next, and may be fine.
      if (answer.status === "refused" && !sameDraft(draft, latest)) return;
      problem = answer;
    }
  }

  return {
    state,

    /** The newest text on the screen. */
    change(draft: Draft) {
      if (sameDraft(draft, latest)) return;
      latest = draft;
      copy();
      // Too long, for example: the next text may be fine.
      if (problem?.status === "refused") problem = null;
      if (!running && !failed) {
        if (state().clean) clearTimeout(timer);
        else schedule(PAUSE);
      }
      tell();
    },

    /** Saves everything now. True when the server has the newest text. */
    async flush({ evenEmpty = false } = {}): Promise<boolean> {
      for (let i = 0; i < 5; i++) {
        if (running) await running;
        if (stopped || problem) return false;
        if (clean() || (untouched() && !evenEmpty)) return true;
        await run();
        if (failed) return false;
      }
      return clean();
    },

    /**
     * Sends the text once more to learn what the server has now, when publishing had no
     * good answer. The save then says "saved", or shows the conflict.
     */
    async check() {
      if (running) await running;
      if (problem || stopped) return;
      unsure ??= latest;
      await run();
    },

    /** "Try again", a network that is back, or a return from the sign-in page. */
    retry() {
      if (problem?.status === "newer" || problem?.status === "gone" || stopped) return;
      problem = null;
      tries = 0;
      tell();
      if (!state().clean) void run();
    },

    /** After a conflict: my text goes over the newer one. */
    keepMine() {
      if (problem?.status !== "newer") return;
      version = problem.version;
      confirmed = problem.draft;
      problem = null;
      tell();
      if (clean()) copy();
      else void run();
    },

    /** The screen shows this version now: after a conflict, publishing or discarding. */
    reset(newVersion: number, draft: Draft) {
      round++;
      clearTimeout(timer);
      exists = true;
      version = newVersion;
      latest = confirmed = draft;
      unsure = problem = null;
      failed = false;
      tries = 0;
      copy();
      tell();
    },

    /** Goes on as a new post, with the text that is on the screen. */
    startOver(empty: Draft) {
      round++;
      exists = false;
      version = 0;
      confirmed = empty;
      unsure = problem = null;
      failed = false;
      tell();
      void run();
    },

    /** The post is published or deleted: nothing more to do here. */
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
export type Autosave = ReturnType<typeof createAutosave>;
