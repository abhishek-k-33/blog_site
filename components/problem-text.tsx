import type { Problem } from "@/lib/reactions/toggle";
import { signInPath } from "@/lib/params";

/** What went wrong, and a way to sign in again when that is the reason. */
export const ProblemText = ({ problem, back }: { problem: Problem; back: string }) => (
  <>
    {problem.problem}
    {problem.signedOut && (
      <>
        {" "}
        <a className="link" href={signInPath(back)}>
          Sign in
        </a>
      </>
    )}
  </>
);
