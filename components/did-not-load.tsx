"use client";

import { catchError } from "next/error";
import { useRouter } from "next/navigation";

/** A sheet that could not be filled. As big as a note, or the only thing on the page. */
export function DidNotLoad({ retry, wholePage }: { retry?: () => void; wholePage?: boolean }) {
  const router = useRouter();
  const Heading = wholePage ? "h1" : "h3";
  return (
    <section className={`sheet sheet-state ${wholePage ? "mt-12 max-phone:mt-6" : ""}`} role="alert">
      <Heading className="text-t4">Did not load</Heading>
      <p className="mt-2">Something went wrong on our side. Nothing is lost.</p>
      <button type="button" className="link mt-3 min-h-11" onClick={retry ?? (() => router.refresh())}>
        Try again
      </button>
    </section>
  );
}

/** Put around a part of a page that may fail on its own, such as the comments. */
export const MayFail = catchError((_: object, { retry }) => <DidNotLoad retry={retry} />);
