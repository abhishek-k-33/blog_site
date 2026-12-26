# miniblogs

A small blog site. Anyone can read. People with an account can write one line or a whole page.

This branch is version 2, a full rebuild. The old site is on `main` and stays online until v2 is ready. What is planned and what is done: [PLAN.md](PLAN.md). How it looks and why: [design/DESIGN.md](design/DESIGN.md).

## What works now

- Reading without an account: all posts, tags, single posts with their comments, people's pages and search
- Link previews with a picture for every public post
- Writing: one editor for a line or a whole page, with pictures, tags and a cover image
- Drafts that save themselves, a private preview, and changes to a public post that stay private until you publish them
- Deleting your own posts and drafts, with their pictures
- Making an account with email or Google, signing in and out, getting a new password
- Choosing your username
- Light and dark theme

Next: claps, saving, following and new comments.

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

To look around as a signed-in person, use **mossy@example.com** with the password **soup-and-paper**. Mossy also has a hidden post, some drafts, and a public post with changes that are not public yet. All sample people have the same password; their names are in `e2e/sample.sql`. This login exists only on your computer.

The command also prints the address where emails arrive. Ctrl+C stops everything and deletes the sample data.

## Pages

| Address | What it shows |
|---|---|
| `/` | All posts, newest first |
| `/tags/<name>` | Posts with one tag |
| `/posts/<id>` | One post, its comments, and three more to read. Same addresses as the old site |
| `/profile/<username>` | A person and their posts. A private profile shows only the name |
| `/search?q=<words>` | Search in titles and posts |
| `/me`, `/me/drafts` | Your own posts and drafts |
| `/write` | The editor, empty. After the first save the address becomes `/edit/<id>` |
| `/edit/<id>` | The editor with your own post. Everybody else gets "not here" |
| `/edit/<id>/preview` | Your post as readers will see it. Only for you |
| `/pictures/<post id>/<file>` | A picture that was added to a post |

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
| `app/` | The pages. `(site)` is the normal site, `(door)` the sign-in pages, `(studio)` the editor |
| `components/` | Parts used on more than one page |
| `lib/` | Settings, sign-in rules, security checks. `lib/posts` reads posts and cleans them. `lib/writing` saves them: autosave, safety copies, tags, pictures |
| `assets/` | Fonts, logo, pictures of Mero the cat, and the parts of the preview pictures |
| `e2e/` | Browser tests, the small login server for them, and the sample posts |
| `supabase/` | The database: tables, rules, tests ([read more](supabase/README.md)) |
| `design/` | The approved design |

## How saving works

- The editor saves about 1.5 seconds after you stop typing. Every save has a number. If the post was changed somewhere else, the site stops saving and asks which text to keep.
- Text that is not saved yet is also kept in this browser. After a crash the editor offers it back. Signing out removes the copies of that account, and asks first if some text is not saved.
- Changes to a public post wait in their own table until "Publish changes".
- Old posts can hold things the editor cannot keep. Then it says so before you change anything.
- A picture that you paste from another of your posts is copied, so it stays when the other post is deleted.
- Pictures are made smaller in the browser, which also removes the place where a photo was taken.

## Safety rules

- Only the server reads and writes data in Supabase, with the public key. No key is ever sent to a page. A test checks every page and script.
- If a secret key is put in the place of the public one, sign-in stays off.
- The text of a post is cleaned every time it is shown (`lib/posts/html.ts`), because anyone with an account could send any HTML to the database.
- Everything that changes a post asks who is signed in, and refuses requests from other websites.
- An uploaded picture is checked by its first bytes, not its name. It gets a random name and is shown from our own address, where it can never run as a page.
- A picture is public as soon as it is uploaded, for anyone who has its address. The address cannot be guessed, but do not put secrets in a picture of a draft.
- Link previews are made as if a stranger asked. So they never show drafts, hidden posts or private people's posts.
- The database decides who may do what. The website only checks early, to give better messages.

## Licence

The code is under the [MIT licence](LICENSE). The fonts in `assets/fonts` and `assets/preview` are under the SIL Open Font License; the licence files are in `assets/fonts`.
