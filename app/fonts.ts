import localFont from "next/font/local";

/** Self-hosted, both under the SIL Open Font License (licence files in assets/fonts). */
const display = localFont({
  src: "../assets/fonts/grandstander.woff2",
  weight: "700",
  display: "swap",
  variable: "--ff-display",
});
const body = localFont({
  src: "../assets/fonts/atkinson-hyperlegible-next.woff2",
  weight: "400 600",
  display: "swap",
  variable: "--ff-body",
});

export const fontVariables = `${display.variable} ${body.variable}`;
