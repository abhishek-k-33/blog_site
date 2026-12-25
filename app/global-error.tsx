"use client";

import "./globals.css";
import { fontVariables } from "./fonts";
import ErrorPage from "./error";

/** The last net: the layout itself broke, so this brings its own html and body. */
export default function GlobalError({ retry }: { retry: () => void }) {
  return (
    <html lang="en" className={fontVariables}>
      <body>
        <title>Something went wrong - miniblogs</title>
        <ErrorPage retry={retry} />
      </body>
    </html>
  );
}
