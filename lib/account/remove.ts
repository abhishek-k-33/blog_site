/** The steps of deleting an account, in an order that can always be tried again. */

export type AccountTools = {
  loginExists: (id: string) => Promise<boolean>;
  /** The next files to remove, not those that old posts need. Empty when none are left. */
  nextPictures: (id: string) => Promise<string[]>;
  removeFiles: (names: string[]) => Promise<void>;
  /** Also fine when the login is gone already. Everything in the database goes with it. */
  removeLogin: (id: string) => Promise<void>;
};

export type Removed =
  | "done"
  /** The account is gone, but not every picture. Nobody can sign in any more to try again. */
  | "pictures-left"
  /** Everything is still there. */
  | "nothing"
  /** The account is still there. Pictures may be gone. */
  | "partly"
  /** The answer got lost, so the account may be there or not. */
  | "unknown";

const AT_ONCE = 100;

/** Removes files until none are left. The list is asked for again, so new ones are found too. */
export async function removePictures(tools: AccountTools, id: string, onStart?: () => void) {
  let before = "";
  for (;;) {
    const names = await tools.nextPictures(id);
    if (names.length === 0) return;
    if (names.join() === before) throw new Error("removing pictures: they are still there");
    before = names.join();
    onStart?.();
    for (let i = 0; i < names.length; i += AT_ONCE) await tools.removeFiles(names.slice(i, i + AT_ONCE));
  }
}

/**
 * Pictures first, because without the login nobody could ask for them to be removed any
 * more. Then the login, and with it everything in the database, in one step. Then a last
 * look for pictures that arrived in the meantime.
 */
export async function removeAccount(
  tools: AccountTools,
  id: string,
  log: (what: string) => void,
): Promise<Removed> {
  const note = (error: unknown) => log(error instanceof Error ? error.message : "unknown problem");
  let started = false;
  try {
    // Also proves that the secret key works, before anything is removed.
    if (await tools.loginExists(id)) await removePictures(tools, id, () => (started = true));
  } catch (error) {
    note(error);
    return started ? "partly" : "nothing";
  }

  try {
    await tools.removeLogin(id);
  } catch (error) {
    note(error);
    // A lost answer is not a "no": look.
    const there = await tools.loginExists(id).catch(() => null);
    if (there === null) return "unknown";
    if (there) return started ? "partly" : "nothing";
  }

  try {
    await removePictures(tools, id);
    return "done";
  } catch (error) {
    note(error);
    return "pictures-left";
  }
}
