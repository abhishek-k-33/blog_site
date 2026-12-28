/** A line of news. Errors are read out at once, other news when the reader is ready. */
export function Message({ tone = "info", children }: { tone?: "info" | "error"; children: React.ReactNode }) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={tone === "error" ? "font-semibold text-error" : "font-semibold"}
    >
      {children}
    </div>
  );
}
