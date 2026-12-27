import { FAILED, NOT_ADMIN, NOT_KNOWN, type Answer } from "@/lib/admin/words";

/** Asks our own server for one action. Never throws: a lost answer is an answer too. */
export async function send<Extra extends object = never>(input: object): Promise<Answer | Extra> {
  let response: Response;
  try {
    response = await fetch("/admin/do", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  } catch {
    return { problem: NOT_KNOWN };
  }
  // Like every stranger: the server says that this address does not exist.
  if (response.status === 404) return { problem: NOT_ADMIN };
  if (!response.ok) return { problem: response.status >= 500 ? NOT_KNOWN : FAILED };
  return response.json().catch((): Answer => ({ problem: NOT_KNOWN }));
}
