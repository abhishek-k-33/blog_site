/**
 * The letters in the fonts of assets/preview, except the few signs that next/og takes for
 * emoji. It fetches everything it does not have from other companies' servers, and with
 * that it would tell them what people write here. So only these signs may reach it.
 */
const KNOWN =
  /^[\u0020-\u007e\u00a1-\u00a8\u00aa-\u00ac\u00b0-\u00b4\u00b6-\u00ff\u0102\u0131\u0152\u0153\u2013\u2014\u2018-\u201a\u201c-\u201e\u2022\u2026\u2039\u203a\u20ac\u2212]$/;

/** The text without emoji and other signs, or null when it has letters we cannot draw. */
export function drawable(text: string): string | null {
  let result = "";
  for (const sign of text.normalize("NFC").replace(/\s+/gu, " ")) {
    if (KNOWN.test(sign)) result += sign;
    else if (/[\p{L}\p{N}]/u.test(sign)) return null;
  }
  return result.replace(/ +/g, " ").trim() || null;
}
