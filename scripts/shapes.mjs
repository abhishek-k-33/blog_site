// Puts the drawn paper shapes into one CSS file, as data URLs, so they are there
// at the first paint and on the first hover. Run after changing the drawings in
// design/mockups/shapes: pnpm shapes
import { readFileSync, writeFileSync } from "node:fs";

const from = new URL("../design/mockups/shapes/", import.meta.url);
const to = new URL("../app/styles/shapes.css", import.meta.url);

// CSS name: file name. Add a line when a new part of the site needs a shape.
const themed = {
  sheet: "sheet",
  "sheet-b": "sheet-b",
  "sheet-lift": "sheet-lift",
  saved: "sheet-saved",
  "saved-lift": "sheet-lift-saved",
  under: "under",
  quiet: "quiet",
  "quiet-hover": "quiet-hover",
  field: "field",
  "field-error": "field-error",
  off: "off",
  line: "line",
  drop: "drop",
  danger: "danger",
  "danger-hover": "danger-hover",
};
const same = {
  amber: "sheet-amber",
  strong: "strong",
  "strong-hover": "strong-hover",
  marker: "marker",
  tick: "tick",
};

const url = (file) => {
  const svg = readFileSync(new URL(`${file}.svg`, from), "utf8")
    .trim()
    .replaceAll('"', "'");
  return `url("data:image/svg+xml,${svg.replace(/[%#<>]/g, encodeURIComponent)}")`;
};
const lines = (names, theme = "") =>
  Object.entries(names)
    .map(([name, file]) => `  --i-${name}: ${url(file + theme)};`)
    .join("\n");

writeFileSync(
  to,
  `/* Made by scripts/shapes.mjs. Do not edit by hand. */
:root {
${lines(same)}
${lines(themed, "-light")}
  @variant dark {
${lines(themed, "-dark")}
  }
}
`,
);
