import { Message } from "./message";

/** Shown instead of a form when the Supabase settings are missing or wrong. */
export const SignInIsOff = () => (
  <>
    <Message tone="error">Sign-in is switched off right now.</Message>
    <p>
      The Supabase settings of this site are missing or wrong. If this is your site: the server log says which
      one, and <code>.env.example</code> shows what is needed.
    </p>
  </>
);
