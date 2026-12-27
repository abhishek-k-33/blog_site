/**
 * A full page load. After the first save the address is /edit/..., but Next.js still has the
 * page as /write, so its own Back button would show an empty editor. It also lets the
 * browser ask before unsaved text is left behind.
 */
export const load = (address: string) => window.location.assign(address);
