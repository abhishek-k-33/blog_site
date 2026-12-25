type Props = Omit<React.ComponentProps<"input">, "id"> & {
  name: string;
  label: string;
  hint?: string;
  error?: string;
  /** A small link at the right of the label. */
  aside?: React.ReactNode;
};

/** A labelled field. The hint and the error are tied to it for screen readers. */
export function Field({ name, label, hint, error, aside, ...input }: Props) {
  const hintId = hint && `${name}-hint`;
  const errorId = error && `${name}-error`;
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between">
        <label className="font-semibold" htmlFor={name}>
          {label}
        </label>
        {aside}
      </div>
      <input
        {...input}
        className="input"
        id={name}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={[errorId, hintId].filter(Boolean).join(" ") || undefined}
      />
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
