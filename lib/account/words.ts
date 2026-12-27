/** The words of the box that asks before an account is deleted. */

export type Summary = {
  posts: number;
  /** How many of them came from the first site, for an account that was known then. */
  movedPosts: number;
  drafts: number;
  /** By other people, under the posts that go. */
  otherComments: number;
  /** With the name of an old author, so they stay. */
  oldPosts: number;
  comments: number;
  /** By other people, under this person's comments on posts that stay. */
  keptReplies: number;
  claps: number;
  saved: number;
  follows: number;
  pictures: number;
};

const some = (count: number, one: string, many = `${one}s`) =>
  count > 0 ? [`${count} ${count === 1 ? one : many}`] : [];

const list = (parts: string[]) =>
  parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;

/** One line for each kind of thing that goes. Nothing is listed that is not there. */
export function whatGoes(all: Summary): string[] {
  const texts = list([...some(all.posts, "post"), ...some(all.drafts, "draft")]);
  const others = some(all.otherComments, "comment by other people", "comments by other people")[0];
  return [
    texts && (others ? `${texts}, with ${others}` : texts),
    all.movedPosts > 0 &&
      `${all.movedPosts} of these posts ${all.movedPosts === 1 ? "is" : "are"} from the first version of this site`,
    ...some(all.comments, "comment you wrote", "comments you wrote"),
    ...some(all.pictures, "picture"),
    list([
      ...some(all.claps, "post you clapped for", "posts you clapped for"),
      ...some(all.saved, "saved post"),
      ...some(all.follows, "follow (you or them)", "follows (you or them)"),
    ]),
  ].filter((line) => typeof line === "string" && line !== "") as string[];
}

/** What does not go. Empty when everything goes. */
export function whatStays({ oldPosts, keptReplies }: Summary): string[] {
  return [
    ...(oldPosts > 0
      ? [
          oldPosts === 1
            ? "1 old post stays, with its pictures. It came from the first version of this site under an old author name, and was linked to you later. It keeps that name, and is not connected to you any more. If people cannot see it now, it stays hidden."
            : `${oldPosts} old posts stay, with their pictures. They came from the first version of this site under an old author name, and were linked to you later. They keep that name, and are not connected to you any more. If people cannot see them now, they stay hidden.`,
        ]
      : []),
    ...(keptReplies > 0
      ? [
          keptReplies === 1
            ? "1 reply that somebody else wrote to a comment of yours stays, without your comment."
            : `${keptReplies} replies that other people wrote to your comments stay, without your comments.`,
        ]
      : []),
  ];
}

/** When the answer to a new password gets lost, it can be saved or not. */
export const LOST_PASSWORD =
  "We got no answer, so we do not know if your new password is saved. Try again. If your current password is refused, the new one is saved already.";
export const LOST_PROFILE =
  "We got no answer, so we do not know if this was saved. Your text is still here: save it again.";
export const LOST_EMAIL =
  "We got no answer, so we do not know if the links were sent. Look in your mailboxes, or try again in a minute.";
