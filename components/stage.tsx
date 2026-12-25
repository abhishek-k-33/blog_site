import { Mero, type Pose } from "./mero";

/** One big amber sheet with Mero: page not found, errors, pages that are not built yet. */
export function Stage({ title, pose, children }: { title: string; pose: Pose; children: React.ReactNode }) {
  return (
    <section className="sheet sheet-amber stage">
      <div>
        <h1>{title}</h1>
        {children}
      </div>
      <Mero pose={pose} />
    </section>
  );
}
