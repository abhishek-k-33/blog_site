"use client";

import { saveProfile } from "@/app/(site)/settings/actions";
import { Button } from "@/components/button";
import { Field } from "@/components/field";
import { Message } from "@/components/message";
import { Problem, useForm } from "@/components/use-form";
import { LOST_PROFILE } from "@/lib/account/words";
import { BIO_MAX } from "@/lib/auth/inputs";

type Props = { userId: string; username: string; name: string; bio: string };

export function ProfileForm({ userId, username, name, bio }: Props) {
  const { state, form } = useForm(saveProfile, LOST_PROFILE);
  const { values = { username, displayName: name, bio }, errors } = state;
  return (
    <form {...form}>
      <input type="hidden" name="user" value={userId} />
      <div className="lines">
        <Field
          name="displayName"
          label="Name"
          autoComplete="off"
          hint="Shown on everything you post."
          defaultValue={values.displayName}
          error={errors?.displayName}
        />
        <Field
          name="username"
          label="Username"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          hint={`The address of your page is /profile/${username}. A new username changes it, and old links to your page stop working.`}
          defaultValue={values.username}
          error={errors?.username}
        />
        <Field
          name="bio"
          label="About you"
          rows={3}
          hint={`Up to ${BIO_MAX} characters.`}
          defaultValue={values.bio}
          error={errors?.bio}
        />
        <Problem state={state} />
        {state.done && <Message>{state.done}</Message>}
      </div>
      <div className="pair">
        <Button strong busyText="Saving">
          Save profile
        </Button>
      </div>
    </form>
  );
}
