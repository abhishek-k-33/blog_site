import { Mero, type Pose } from "./mero";

type Props = {
  /** Two short lines, for example ["Come in,", "sit down."] */
  title: [string, string];
  text: string;
  pose?: Pose;
  children: React.ReactNode;
};

/** The layout of the sign-in pages: Mero's amber sheet beside a paper sheet with the form. */
export function Door({ title, text, pose = "hello", children }: Props) {
  return (
    <div className="door">
      <section className="sheet sheet-amber door-mero">
        <div>
          <h1>
            {title[0]}
            <br />
            {title[1]}
          </h1>
          <p>{text}</p>
        </div>
        <Mero pose={pose} />
      </section>
      <section className="sheet sheet-b door-form">{children}</section>
    </div>
  );
}
