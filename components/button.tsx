"use client";

import { useFormStatus } from "react-dom";

type Props = React.ComponentProps<"button"> & {
  strong?: boolean;
  /** Shown while the form is being sent, for example "Signing in". */
  busyText?: string;
};

/**
 * One strong button per task. A submit button knows when its form is being sent: it
 * changes its words and ignores more clicks, but keeps the keyboard focus.
 */
export function Button({ strong, busyText, className = "", children, type = "submit", ...rest }: Props) {
  const { pending } = useFormStatus();
  const busy = pending && type === "submit";
  return (
    <button
      {...rest}
      type={type}
      className={`btn ${strong ? "btn-strong" : ""} ${className}`}
      aria-disabled={busy || undefined}
      onClick={busy ? (event) => event.preventDefault() : rest.onClick}
    >
      {busy ? (busyText ?? children) : children}
      {busy && <span className="dots" aria-hidden="true" />}
    </button>
  );
}
