import { MAX_NOTE, MAX_REASON } from "@/lib/admin/words";
import { DoButton } from "./do-button";

type Props = {
  about: "post" | "comment";
  id: string;
  /** For the name of the button: the title, or whose comment it is. */
  name: string;
  /** Open reports, which are closed with it. */
  reports: number;
};

/** Hide, with the reason that the author sees. */
export const Hide = ({ about, id, name, reports }: Props) => (
  <DoButton
    label="Hide"
    about={about === "post" ? name : `the comment by ${name}`}
    action={{ do: `hide-${about}`, id }}
    ask={{
      title: `Hide this ${about}?`,
      children: (
        <>
          <p>
            {about === "post"
              ? "Then only you and the author can see it. You can show it again at any time."
              : "Then only you, the person who wrote it and the author of the post can see it. You can show it again at any time."}
          </p>
          {reports > 0 && (
            <p>
              All open reports about it will be closed: {reports} right now, and any that arrives before you
              are done. Nobody is told who sent them.
            </p>
          )}
        </>
      ),
      fields: [
        {
          name: "reason",
          label: "Reason",
          hint: `The person who wrote the ${about} sees this reason.`,
          max: MAX_REASON,
          rows: 2,
        },
        ...(reports > 0
          ? [{ name: "note", label: "Note", hint: "Only for you.", max: MAX_NOTE, optional: true }]
          : []),
      ],
      go: `Hide ${about}`,
      busyText: "Hiding",
    }}
  />
);

/** `stop`: somebody else hides it as well, so this alone does not show it. */
export const ShowAgain = ({ about, id, name, stop }: Omit<Props, "reports"> & { stop?: boolean }) => (
  <DoButton
    label={stop ? "Stop hiding" : "Show again"}
    about={about === "post" ? name : `the comment by ${name}`}
    action={{ do: `show-${about}`, id }}
  />
);
