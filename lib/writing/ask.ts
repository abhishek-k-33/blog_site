export const jsonHeaders = { "Content-Type": "application/json" };

/** Talks to our own server. Throws when there is no useful answer. */
export async function ask<T extends { status: string }>(address: string, init: RequestInit): Promise<T> {
  const response = await fetch(address, { method: "POST", signal: AbortSignal.timeout(30_000), ...init });
  // Surely not done, and it never will be: not the same as no answer.
  if ([400, 403, 413].includes(response.status)) {
    const message =
      response.status === 413
        ? "This is too big for our server."
        : "Our server did not take this. Load this page again, then try once more.";
    return { status: "refused", message } as unknown as T;
  }
  const answer = await response.json();
  if (typeof answer?.status !== "string") throw new Error("no answer");
  return answer;
}
