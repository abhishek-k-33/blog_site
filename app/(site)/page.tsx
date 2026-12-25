import { Mero } from "@/components/mero";
import { Message } from "@/components/message";
import { Tabs } from "@/components/tabs";
import { linkProblemText } from "@/lib/auth/errors";
import { getViewer } from "@/lib/auth/viewer";

/** Home. The posts themselves come in M4; until then the desk says so. */
export default async function HomePage({ searchParams }: PageProps<"/">) {
  const [viewer, query] = [await getViewer(), await searchParams];
  const problem = linkProblemText(query.problem);

  return (
    <>
      {viewer ? (
        <h1 className="sr-only">miniblogs</h1>
      ) : (
        <section className="sheet sheet-amber hello">
          <div>
            <h1>
              Write one line.
              <br />
              Or a whole page.
            </h1>
            <p>Short is fine. Anyone can read it.</p>
          </div>
          <Mero pose="sit" />
        </section>
      )}
      {(problem || query.news === "password") && (
        <div className="mt-8">
          {problem ? (
            <Message tone="error">{problem}</Message>
          ) : (
            <Message>Your new password is saved. You are signed out everywhere else.</Message>
          )}
        </div>
      )}
      <h2 className="sr-only">Posts</h2>
      <div className="mt-12 mb-6 max-phone:mt-6 max-phone:mb-4">
        <Tabs label="Posts" tabs={[{ href: "/", label: "All posts" }]} current="/" />
      </div>
      <div className="desk">
        <section className="sheet note">
          <h3>Nothing here yet</h3>
          <p className="big">The desk is ready. Posts come next.</p>
          <p className="foot">Reading comes in the next step.</p>
        </section>
      </div>
    </>
  );
}
