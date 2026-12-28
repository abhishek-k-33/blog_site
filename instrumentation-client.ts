import { PAGE_CHANGE } from "@/lib/page-change";

/** Next.js calls this when somebody goes to another page. components/loading-line.tsx listens. */
export function onRouterTransitionStart(url: string) {
  window.dispatchEvent(new CustomEvent(PAGE_CHANGE, { detail: url }));
}
