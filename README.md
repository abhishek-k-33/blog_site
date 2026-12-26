# miniblogs

A small blog site. Anyone can read. People with an account can write one line or a whole page.

This branch is version 2, a full rebuild. The old site is on `main` and stays online until v2 is ready. What is planned and what is done: [PLAN.md](PLAN.md). How it looks and why: [design/DESIGN.md](design/DESIGN.md).

## What works now

- Reading without an account: all posts, tags, single posts with their comments, people's pages and search
- Link previews with a picture for every public post
- Making an account with email or Google, signing in and out, getting a new password
- Choosing your username
- Light and dark theme

Writing posts comes next. After that: claps, saving, following and new comments.

## Run it on your computer

You need Node 22 or newer and pnpm.

    pnpm install
    cp .env.example .env.local    # then fill it in
    pnpm dev

Open http://localhost:3000. Without the settings the site still opens, but posts do not load, sign-in is off, and the page says so.

## Try it with sample posts

You do not need a Supabase project for this. Run:

    pnpm test:e2e --keep

It builds the site and starts it with a small database and login server on your computer (Linux, needs podman or docker). About 20 invented posts are already there. Open http://localhost:54420.

To look around as a signed-in person, use **mossy@example.com** with the password **soup-and-paper**. Mossy also has a hidden post and a draft. All sample people have the same password; their names are in `e2e/sample.sql`. This login exists only on your computer.

The command also prints the address where emails arrive. Ctrl+C stops everything and deletes the sample data.

## Pages

| Address | What it shows |
|---|---|
| `/` | All posts, newest first |
| `/tags/<name>` | Posts with one tag |
| `/posts/<id>` | One post, its comments, and three more to read. Same addresses as the old site |
| `/profile/<username>` | A person and their posts. A private profile shows only the name |
| `/search?q=<words>` | Search in titles and posts |
| `/me` | Your own page |

## Tests

| Command | What it checks |
|---|---|
| `pnpm format:check` | Code style |
| `pnpm lint` | Common mistakes |
| `pnpm typecheck` | Types |
| `pnpm test` | Small parts on their own |
| `pnpm test:e2e` | The whole site in a browser, with a real login server and invented people |
| `pnpm test:db` | Who may read and change what in the database |

Before the first browser test: `pnpm exec playwright install chromium`. The browser and database tests need podman or docker. They never connect to a real project. GitHub runs all of them for every pull request.

## Where things are

| Folder | What is in it |
|---|---|
| `app/` | The pages. `(site)` is the normal site, `(door)` the sign-in pages |
| `components/` | Parts used on more than one page |
| `lib/` | Settings, sign-in rules, security checks. `lib/posts` reads posts and cleans them |
| `assets/` | Fonts, logo, pictures of Mero the cat, and the parts of the preview pictures |
| `e2e/` | Browser tests, the small login server for them, and the sample posts |
| `supabase/` | The database: tables, rules, tests ([read more](supabase/README.md)) |
| `design/` | The approved design |

## Safety rules

- Only the server reads and writes data in Supabase, with the public key. No key is ever sent to a page. A test checks every page and script.
- If a secret key is put in the place of the public one, sign-in stays off.
- The text of a post is cleaned every time it is shown (`lib/posts/html.ts`), because anyone with an account could send any HTML to the database.
- Link previews are made as if a stranger asked. So they never show drafts, hidden posts or private people's posts.
- The database decides who may do what. The website only checks early, to give better messages.

## Licence

The code is under the [MIT licence](LICENSE). The fonts in `assets/fonts` and `assets/preview` are under the SIL Open Font License; the licence files are in `assets/fonts`.
