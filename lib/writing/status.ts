import type { SaveState } from "./autosave";

export const NOT_PUBLIC = "Changes saved, not public yet";

type Live = { published: boolean; waiting: boolean };

/** What stands in the bar at the top. Null before the editor is ready. */
export function statusOf(save: SaveState | null, { published, waiting }: Live): string {
  if (!save) return "";
  if (save.problem || save.failed) return "Not saved.";
  if (!save.clean) return "Saving";
  if (!save.exists) return "";
  if (!published) return "Draft saved";
  return waiting ? NOT_PUBLIC : "";
}

/**
 * What screen readers hear, or null. They hear about the first save, about trouble, and when
 * it is over. Not about every save.
 */
export function newsOf(before: SaveState | null, now: SaveState): string | null {
  const trouble = Boolean(before?.failed || before?.problem);
  if (now.failed && !before?.failed) return "Not saved. We try again by ourselves.";
  if (now.clean && now.exists && (trouble || !before?.exists)) return "Saved";
  return null;
}
