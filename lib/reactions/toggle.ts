/** What an action gives back when it did not work. The words are for the person. */
export type Problem = {
  problem: string;
  /** Show a link to the sign-in page. */
  signedOut?: boolean;
};
export type Toggled = { on: boolean } | Problem;

export const NO_ANSWER: Problem = { problem: "Did not work. Try again in a minute." };

type State = { on: boolean; problem: Problem | null; busy: boolean };
type Options = {
  on: boolean;
  send: (on: boolean) => Promise<Toggled>;
  onChange: (state: State) => void;
};

/**
 * For Save and Follow. The button changes at once. Quick presses never overtake each
 * other: the last one is sent when the answer to the first is there. When the server
 * says no, the button goes back.
 */
export function createToggle({ on, send, onChange }: Options) {
  let sure = on;
  let want = on;
  let busy = false;

  async function run() {
    busy = true;
    let problem: Problem | null = null;
    while (want !== sure && !problem) {
      const answer = await send(want).catch(() => NO_ANSWER);
      if ("problem" in answer) {
        problem = answer;
        want = sure;
      } else sure = answer.on;
    }
    busy = false;
    onChange({ on: want, problem, busy });
  }

  return {
    press() {
      want = !want;
      onChange({ on: want, problem: null, busy: true });
      if (!busy) void run();
    },
    /** The page was made again and knows better, for example after a press in another tab. */
    sync(now: boolean) {
      if (busy || now === want) return;
      sure = want = now;
      onChange({ on: now, problem: null, busy });
    },
  };
}
