import { ShortTime } from "@/components/short-time";
import { lineOf, type Activity } from "@/lib/admin/log";
import { DoButton } from "./do-button";

type Props = {
  entries: Activity[];
  /** On the log page itself: reasons, and a way to finish removing pictures. */
  full?: boolean;
  /** The secret key is there, so pictures can be removed. */
  canRemove?: boolean;
};

/** What was done, in sentences. Nothing here can be changed. */
export const ActivityList = ({ entries, full, canRemove }: Props) => (
  <ul className="rows">
    {entries.map((entry) => {
      const { parts, more } = lineOf(entry);
      return (
        <li key={entry.id}>
          <div>
            <p>{parts.map((part, i) => (typeof part === "string" ? part : <b key={i}>{part.name}</b>))}</p>
            {full && more && <p className="text-t1 text-muted">{more}</p>}
            {full && entry.files > 0 && (
              <div className="text-t1">
                <p className="text-muted">
                  {entry.files === 1 ? "One of its pictures is" : `${entry.files} of its pictures are`} still
                  stored: another post shows {entry.files === 1 ? "it" : "them"}, or removing did not work.
                </p>
                {canRemove ? (
                  <DoButton
                    label="Remove the pictures"
                    about="that no other post shows"
                    action={{ do: "remove-pictures", id: entry.target_id }}
                  />
                ) : (
                  <p className="text-muted">
                    Removing them needs the secret key of the site, which is missing.
                  </p>
                )}
              </div>
            )}
          </div>
          <ShortTime value={entry.created_at} className="text-t1 text-muted" />
        </li>
      );
    })}
  </ul>
);
