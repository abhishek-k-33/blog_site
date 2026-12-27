/** A page of plain words about the site itself, on one sheet. */
export const PlainPage = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <article className="sheet plain-page">
    <h1>{title}</h1>
    <div className="prose">{children}</div>
  </article>
);
