/** The words of some HTML, for a copy to paste somewhere else. Only in the browser. */
export function wordsOf(html: string) {
  const spaced = html.replace(/<(?:\/(?:p|h[1-6]|li|tr|pre)|br|hr)>/g, "$&\n");
  return new DOMParser().parseFromString(spaced, "text/html").body.textContent.trim();
}
