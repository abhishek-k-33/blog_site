const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "12 Dec", and "12 Dec 2024" for other years. In UTC, so everybody sees the same day. */
export function shortDate(value: string, now = new Date()): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const day = `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
  return date.getUTCFullYear() === now.getUTCFullYear() ? day : `${day} ${date.getUTCFullYear()}`;
}

/** "Edited today" or "Edited 9 Dec", for drafts. */
export const editedDate = (value: string, now = new Date()): string => {
  const day = shortDate(value, now);
  return `Edited ${day === shortDate(now.toISOString(), now) ? "today" : day}`;
};
