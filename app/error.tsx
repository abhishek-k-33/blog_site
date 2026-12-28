"use client";

import { HeaderBar } from "@/components/header-bar";
import { Stage } from "@/components/stage";
import { ThemeSwitch } from "@/components/theme-switch";

/** Something broke while making a page. The details are in the server log, not here. */
export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <>
      <HeaderBar>
        <ThemeSwitch />
      </HeaderBar>
      <main className="wrap">
        <Stage title="Something fell off the desk." pose="surprised">
          <p>This page did not load. It is our fault, not yours.</p>
          <button type="button" className="btn" onClick={() => retry()}>
            Try again
          </button>
        </Stage>
      </main>
    </>
  );
}
