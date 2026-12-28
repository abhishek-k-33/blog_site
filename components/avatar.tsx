/** The first letter of a name on a small sheet. Decorative: the name always stands next to it. */
export const Avatar = ({ name, className = "" }: { name: string; className?: string }) => (
  <span className={`avatar ${className}`} aria-hidden="true">
    {initial(name)}
  </span>
);

export const initial = (name: string) => ([...name.trim()][0] ?? "?").toUpperCase();
