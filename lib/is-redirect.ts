import { unstable_rethrow } from "next/navigation";

/** An action that ends with a redirect arrives in the browser as an error that Next.js knows. */
export function isRedirect(error: unknown) {
  try {
    unstable_rethrow(error);
    return false;
  } catch {
    return true;
  }
}
