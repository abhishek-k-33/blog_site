/** Removing the picture files of a post that is deleted already. Can always be tried again. */

export type PostPictureTools = {
  /** Nothing for a post that still exists. `used`: another post shows it, so it must stay. */
  find: (postId: string) => Promise<{ file: string; used: boolean }[]>;
  removeFiles: (names: string[]) => Promise<void>;
};

export type PicturesRemoved = {
  /** Files that stay because another post shows them. */
  kept: number;
  /** Something went wrong: files can be left. The activity log offers to try again. */
  left: boolean;
};

const AT_ONCE = 100;

export async function removePostPictures(
  tools: PostPictureTools,
  postId: string,
  log: (what: string) => void,
): Promise<PicturesRemoved> {
  try {
    const goes = (await tools.find(postId)).filter(({ used }) => !used).map(({ file }) => file);
    for (let i = 0; i < goes.length; i += AT_ONCE) await tools.removeFiles(goes.slice(i, i + AT_ONCE));
    // The storage says "fine" also about files it did not remove, so look again.
    const still = await tools.find(postId);
    return { kept: still.filter(({ used }) => used).length, left: still.some(({ used }) => !used) };
  } catch (error) {
    log(error instanceof Error ? error.message : "unknown problem");
    return { kept: 0, left: true };
  }
}

/** What to type before "Delete forever" works. A title can hold signs that nobody can see or type. */
export const titleToType = (title: string) => title.replace(/[\s\p{Cf}\p{Cc}]+/gu, " ").trim() || "no title";
export const isTitle = (typed: string, title: string) =>
  titleToType(typed) === titleToType(title) && typed.trim() !== "";
