import { Avatar } from "./avatar";

type Props = { name: string; username?: string; bio?: string; children?: React.ReactNode };

/** The top of a profile. The children are the buttons at the right. */
export function Person({ name, username, bio, children }: Props) {
  return (
    <header className="who">
      <Avatar name={name} />
      <div className="who-name">
        <h1>{name}</h1>
        {username && <p className="text-muted">@{username}</p>}
      </div>
      {bio?.trim() && <p className="who-bio">{bio}</p>}
      {children && <div className="who-do">{children}</div>}
    </header>
  );
}
