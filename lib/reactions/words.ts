/** Answers of the database, in words a reader understands. */

export const SIGNED_OUT = "You are signed out. Sign in again, then try once more.";
export const OTHER_PERSON = "Another account is signed in now, so nothing was changed. Load this page again.";
export const PAUSED = "Your account is paused, so you cannot do this now.";
export const NOT_HERE = "This is not here any more. Load this page again.";
export const FAILED = "Did not work. Try again in a minute.";
export const CLOSED = "Comments are closed now, so this was not posted.";

type What = "save" | "follow" | "comment" | "reply" | "report";

/** Null: something is broken, and it belongs in the log. */
export function refusal(what: What, code: string | undefined): string | null {
  switch (code) {
    case "PT429":
      return what === "report"
        ? "You sent many reports today. Try again tomorrow."
        : "That is a lot of comments in a short time. Wait ten minutes, then try again.";
    case "23514":
      if (what === "reply")
        return "You cannot reply to this comment any more. You can post your text as a new comment.";
      return what === "follow" ? "You cannot follow yourself." : null;
    case "23503":
    case "P0002":
      return NOT_HERE;
    case "42501":
      return what === "follow" ? "You cannot follow this person now." : NOT_HERE;
    default:
      return null;
  }
}
