/**
 * Would the editor lose something of an old post? Compares the cleaned HTML that went in
 * with the HTML the editor makes of it. Not the tags themselves: the editor writes "strong"
 * for "b" and puts a "p" in every list item, which changes nothing. What counts is each
 * letter with everything it stands in (bold, link, heading, list, table), in the same order,
 * and the pictures, lines and breaks between them.
 */

/** Different tags that mean the same here. */
const SAME: Record<string, string> = { b: "strong", i: "em", del: "s", ins: "u" };
/** Boxes that only start a new line. */
const PLAIN = new Set(["p", "div"]);
const IGNORED = new Set(["thead", "tbody"]);
const INLINE = new Set(["strong", "em", "s", "u", "mark", "small", "code", "a"]);

const TAG = /<(\/?)([a-z][a-z0-9]*)((?:"[^"]*"|[^">])*)>|[^<]+/g;
const attribute = (attributes: string, name: string) =>
  new RegExp(`\\s${name}="([^"]*)"`).exec(attributes)?.[1] ?? "";

const BREAK = "\n";

function pieces(html: string): string[] {
  const open: string[] = [];
  const found: string[] = [];
  const add = (piece: string) => {
    if (piece === BREAK && [BREAK, undefined].includes(found.at(-1))) return;
    found.push(piece);
  };
  for (const [text, slash, tag, attributes] of html.matchAll(TAG)) {
    if (!tag) {
      const inPre = open.includes("pre");
      // In any order: bold in italic is italic in bold.
      const around = [...new Set(open)].sort().join(" ");
      for (const letter of inPre ? text : text.replace(/[ \t\r\n\f]+/g, " ")) {
        // Which side of a bold word its space is on does not matter.
        if (letter === "\n") add(BREAK);
        else found.push(letter === " " && !inPre ? " " : `${letter} ${around}`);
      }
      continue;
    }
    const name = SAME[tag] ?? tag;
    if (name === "br") add(BREAK);
    else if (name === "hr") found.push("hr");
    else if (name === "img") {
      found.push(`img ${attribute(attributes, "src")} ${attribute(attributes, "alt")} ${open.includes("a")}`);
    } else if (PLAIN.has(name)) add(BREAK);
    else if (IGNORED.has(name)) continue;
    // The editor always writes "pre" with "code" in it.
    else if (name === "code" && open.includes("pre")) continue;
    else if (slash) {
      const at = open.findLastIndex((entry) => entry.split("=")[0] === name);
      if (at !== -1) open.splice(at, 1);
      if (!INLINE.has(name)) add(BREAK);
    } else {
      open.push(name === "a" ? `a=${attribute(attributes, "href")}` : name);
      if (!INLINE.has(name)) {
        add(BREAK);
        // A new list item or cell is more than a new line.
        found.push(`<${name}>`);
      }
    }
  }
  // Line breaks and spaces beside a box, a picture's line or the ends show nothing.
  const isBox = (piece: string | undefined) => piece === undefined || /^(<.+>|hr)$/.test(piece);
  let result = found;
  for (let before = -1; before !== result.length;) {
    before = result.length;
    result = result.filter((piece, i) => {
      const near = [result[i - 1], result[i + 1]];
      if (piece === BREAK) return !near.some(isBox) && result[i - 1] !== BREAK;
      if (piece === " ")
        return !near.some((other) => isBox(other) || other === BREAK) && result[i - 1] !== " ";
      return true;
    });
  }
  return result;
}

export function keepsEverything(before: string, after: string): boolean {
  const [a, b] = [pieces(before), pieces(after)];
  return a.length === b.length && a.every((piece, i) => piece === b[i]);
}
