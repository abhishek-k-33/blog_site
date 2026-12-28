/** Paper with three flat bars, while the words are on the way. */
export function LoadingSheets({ count }: { count: number }) {
  return (
    <div className="desk" role="status" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={`sheet note ${i % 2 ? "sheet-b" : ""}`}>
          <Bars />
        </div>
      ))}
    </div>
  );
}

export const Bars = () => (
  <>
    <span className="bar w-1/3" />
    <span className="bar" />
    <span className="bar w-3/4" />
  </>
);
