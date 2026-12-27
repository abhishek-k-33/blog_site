type Props = Omit<React.ComponentProps<"input">, "id"> & {
  name: string;
  label: string;
  hint?: string;
  error?: string;
  /** A small link at the right of the label. */
  aside?: React.ReactNode;
  /** For several lines of text. */
  rows?: number;
};

/** A labelled field. The hint and the error are tied to it for screen readers. */
export function Field({ name, label, hint, error, aside, rows, ...input }: Props) {
  const hintId = hint && `${name}-hint`;
  const errorId = error && `${name}-error`;
  const shared = {
    className: "input",
    id: name,
    name,
    "aria-invalid": error ? true : input["aria-invalid"],
    "aria-describedby": [errorId, hintId].filter(Boolean).join(" ") || undefined,
  };
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between">
        <label className="font-semibold" htmlFor={name}>
          {label}
        </label>
        {aside}
      </div>
      {rows ? (
        <textarea {...shared} rows={rows} defaultValue={input.defaultValue} disabled={input.disabled} />
      ) : (
        <input {...input} {...shared} />
      )}
      {error && (
        <p className="mt-1.5 font-semibold text-error" id={errorId}>
          {error}
        </p>
      )}
      {hint && (
        <p className="mt-1.5 text-t1 text-muted" id={hintId}>
          {hint}
        </p>
      )}
    </div>
  );
}
