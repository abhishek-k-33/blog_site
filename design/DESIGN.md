# miniblogs design: Mero's Paper Desk

Mero (a cat, she/her) lives on a writing desk. Every post is a sheet of paper with one folded corner. A one-line post is a small sheet with big words; a long post is a full page. Drawn outlines, flat colour, amber from her eyes, navy from behind her head.

Status: approved by the owner on 25 December 2026. Pictures: `mockups/png/overview.png`, `states.png` and `logo-sheet.png` in the same folder. Tokens and working CSS: `mockups/miniblogs.css`. The mockups are pictures, not production code.

## 1. Five rules that hold it together

1. **The fold is the bookmark.** Every sheet is folded bottom right. Save a post and its fold turns amber.
2. **Amber paper belongs to Mero.** Her pictures only stand on an amber sheet, and there is at most one per screen. Her dark outline and lettering vanish on navy, so this also makes one picture work in both themes.
3. **Length decides size.** The shorter the post, the bigger the words.
4. **One pen.** Everything is outlined with the same slightly wobbly line.
5. **Same layout in both themes.** Only colour tokens and shape files change.

## 2. Colour

| Token | Light | Dark | Use |
|---|---|---|---|
| `--desk` | `#DDE6EF` | `#151E38` | page background |
| `--paper` | `#FCFDFE` | `#212D51` | sheets, quiet buttons |
| field fill | `#FCFDFE` | `#1A2442` | inputs |
| `--text` | `#1E1813` | `#EEF2FA` | all text |
| `--muted` | `#514D4B` | `#B4C1E0` | date, tag, placeholder |
| `--line` | `#1E1813` | `#B4C1E0` | outlines |
| `--rule` | `#C3CFDC` | `#3A497A` | thin dividers, decoration only |
| flap | `#CBD7E4` | `#3A497A` | underside of a fold |
| `--shade` | `#B9C7D6` | `#0C1326` | flat shadow |
| quiet hover | `#EAF0F6` | `#2B3963` | quiet button hover |
| `--error` | `#A3271E` | `#FF9E8C` | error text and outline |
| `--amber` | `#F2C15A` | same | the only accent |
| amber hover / amber flap | `#F8D27F` / `#FBE3AB` | same | strong button hover / fold on amber |
| `--on-amber` | `#1E1813` | same | text and outline on amber |

Contrast, calculated with the WCAG 2 formula (text needs 4.5):

| Pair | Light | Dark |
|---|---|---|
| text on paper / desk | 17.25 / 13.92 | 12.01 / 14.68 |
| muted on paper / desk | 8.21 / 6.62 | 7.47 / 9.14 |
| text / muted on field | 17.25 / 8.21 | 13.61 / 8.47 |
| text on quiet hover | 15.30 | 10.02 |
| error on paper / desk | 7.19 / 5.81 | 6.75 / 8.25 |
| ink on amber / amber hover | 10.50 / 12.14 | same |
| error on quiet hover | 6.38 | 5.63 |
| amber on paper / desk | **1.64 / 1.33: never text** | 8.05 / 9.85 |

In light mode amber is a fill or an underline, never text and never the only signal: links and the current tag are also weight 600, and saved posts also say "Saved". Error red on amber is only 4.38, so never put error text or a delete button on amber paper.

## 3. Type

- **Grandstander 700**: post titles, one-line posts, headings, logo word. Heavy and slightly uneven, like Mero's outline.
- **Atkinson Hyperlegible Next 400 / 600**: everything else. Made for easy reading.

Both are on Google Fonts under the SIL Open Font License. Self-host them with `font-display: swap`.

| Token | Desktop | Phone (600 and below) | Line height | Use |
|---|---|---|---|---|
| `--t1` | 14 | 14 | 1.55 | date, tag, footer |
| `--t2` | 16 | 16 | 1.55 | interface, card excerpt, comments |
| `--t3` | 19 | 18 | 1.65 | article text, note titles, tags |
| `--t4` | 24 | 21 | 1.12 | article subheads, logo word |
| `--t5` | 32 | 26 | 1.12 | normal notes, section heads |
| `--t6` | 44 | 30 | 1.12 | page card titles, profile name, admin numbers |
| `--t7` | 64 | 36 | 1.02 to 1.08 | post title, very short notes, Mero's greeting |

Sizes are px here; use rem in code. Display letter spacing is -0.01em. Below 360px, `--t7` is 30 and `--t6` is 26. Article lines are at most 616px wide.

## 4. Space and layout

Spacing steps: 4, 8, 12, 16, 24, 32, 48, 72, 112. Content width is 1160 with 32px side margins (16 on phones). Desk gap is 32 (24 on phones).

## 5. Shapes

### Outline
- 2.4px on sheets, 2.2px on buttons and fields. Round joins, corner radius 4 to 5px, sideways wobble up to 1.2px (0.8 on small shapes).
- Shapes are small SVG files stretched with CSS `border-image`. The corners stay fixed and only the edges stretch, so line thickness never changes and no JavaScript is needed.
- `mockups/gen-shapes.js` draws them all. Change a colour there and rerun it.

```css
.sheet { border: 0 solid transparent; border-image: var(--i-sheet) 50 fill / 50px; }
.btn   { border: 0 solid transparent; border-image: var(--i-quiet) 18 fill / 18px; }
```

### Fold
- Always bottom right. 34px on sheets, 46px on hover, 12px on strong buttons (15 on hover). Settings and admin panels are sheets too.
- The corner is cut diagonally so the desk shows through. The flap is a triangle turned inward, with two slightly bowed edges and a soft tip, outlined with the same pen.
- Keep text out of the last 36px of the footer row.
- Two sheet drawings (`sheet`, `sheet-b`) alternate so neighbours do not match exactly.
- Sheets need at least 100px height. Never set a border radius on them.

### Page pile
Long posts show a second sheet underneath, turned 0.5 degrees.

### Shadows, only two
- Rest: `drop-shadow(3px 5px 0 var(--shade))`
- Lifted: `drop-shadow(6px 10px 0 var(--shade))`

No blur. Use `filter`, not `box-shadow`, so the shadow follows the fold.

### Icons
One drawn set in `mockups/mock.js`: 24 grid, shown at 22px, 2.2px round stroke. Search, moon, sun, pen, save (a folded sheet), clap, comment, share, back, list, quote, link, image, close. "On" fills the icon with amber.

**Clap** is two paws meeting, with three short marks above. Outline when not clapped, amber fill when clapped, 1.9px stroke. Shown at 24px beside a post; it still reads at 20px. The label is always "claps" ("1 clap").

## 6. Components

**Logo.** The approved Mero head, same paths, cropped to her face. An amber ring follows the circle and her ears, so she reads on light and dark. Files: `mockups/logo.svg` (24px and up) and `mockups/tab-icon.svg` (under 24px: thicker ring, no navy behind the head). Header size is 44px, or 40px on phones.

**Header.** 60px row on the desk, one drawn line under it. It scrolls away with the page.

| Who | Right side | On phones |
|---|---|---|
| Signed out | search, theme, Sign in (quiet), Write (strong) | search icon, theme, Sign in. Write is hidden because it leads to Sign in anyway |
| Signed in | search, theme, your page, Write | search icon, theme, your page, Write icon |
| Editor | "Draft saved", theme, Preview, Publish | theme and logo word hidden |
| Admin | theme, your page, Back to site | logo word hidden |

**Buttons.** 48px high, 20px side padding, weight 600.

See `mockups/png/states.png` for every state in both themes.

| State | Strong | Quiet | Delete |
|---|---|---|---|
| Default | amber, ink outline, small fold | paper fill, outline, no fold | paper fill, error outline and text |
| Hover | lighter amber, bigger fold | quiet hover fill | quiet hover fill |
| Focus | 3px ring, 3px gap: ink in light, amber in dark | same | same |
| Pressed | moves down 2px | same | same |
| Disabled | desk fill, soft outline, muted text, no fold | same | same |
| Error | button returns to normal, message below in `--error` | same | same |
| Loading | word changes ("Publishing") plus three dots; ignores more clicks | same | same |

One strong button per task. Write in the header is the standing exception. On amber paper use quiet buttons only, with the main one first. The soft outline is `#8D99A8` light, `#5E6E9C` dark.

**Other states**

| | Hover | Pressed | Disabled | Error | Loading |
|---|---|---|---|---|---|
| Field | no change | no change | desk fill, soft outline, muted text | error outline, message says how to fix it | "Checking" and dots below |
| Sheet | up 3px, lifted shadow, 46px fold | down 2px | "Hidden. Only you can see this." | "Did not load" and Try again | three flat bars, no shimmer |
| Tab | 2px underline | same as hover | muted text | message below | three dots after the word |

Focus is the same ring everywhere. A saved sheet keeps its amber fold in every state.

**Post cards.** The whole sheet is one link.

| Kind | Rule | Look |
|---|---|---|
| Tiny note | up to 24 characters | 1/3 width, words at `--t7` |
| Note | up to 140 characters | 1/3 width, words at `--t5` |
| Page | over 140 characters | 2/3 width, title at `--t6`, one 3-line preview at `--t3` (4 lines on phones, 600px wide at most), pile |

Notes put the small title above the big words. Under a post, the "More to read" notes use `--t4`. Footer: author, tag, date, then reading time for pages and "Saved" if saved.

**Tags.** Plain words. The current one is weight 600 with a drawn amber underline. On phones the row scrolls sideways.

**Links in text.** Weight 600, 4px amber underline. On amber paper, a 2px ink underline.

**Fields.** Label above, always visible. 48px high, drawn outline.

**Tick boxes.** Used for every on/off choice, in settings and admin. 28px drawn box in a 44px row; ticked is amber with an ink tick. The whole row is the label.

**Comments.** Text on the desk, not on sheets, so posts stay the main thing. 44px square initial, name, date, text, thin rule between.

**Google button.** Quiet button. Add Google's official logo in production, following its brand rules.

**Delete box.** A paper sheet with an amber sheet behind it and Mero peeking over the edge. The page behind is covered by `--shade` at 82%.
- Title: Delete "Soup day"?
- Text: "This deletes the post, its claps and its 1 comment for good. Nobody can bring it back, not even us." Use the real comment count. This wording is only honest if the post is really removed; if backups keep it for a while, say so.
- Buttons: "Keep it" (strong, focused first) and "Delete for good" (delete style). Escape means keep.

## 7. Pages

**Home.** Signed out: Mero's amber greeting, then tags and posts. Signed in: no greeting, and a Following tab at the right of the tags (last in the row on phones). The desk is a 6-column grid: a page takes 4, a note takes 2. Keep posts in date order. If a row does not fill, leave the desk showing; do not reorder.

**Long post.** 760px sheet in the middle. Author and Follow on the left, clap, comment, save and share on the right. Then comments, then three more posts. No Mero. On your own post, Edit and Delete replace Follow.

**One-line post.** Same page, but a 460px-high sheet with the title small and the sentence at `--t7` (`--t5` past 60 characters).

**Sign in.** Amber sheet with Mero waving, form sheet beside it. "Just read" in the header lets people skip it.

**Write.** One editor for new and existing posts. Toolbar (bold, italic, heading, list, quote, link, picture) above a 760px sheet; tags and cover image at the side, or below on narrower screens.
- Words start at `--t7` and step down as the post grows: `--t5` past 60 characters, `--t3` past 140. The published post page uses the same steps. Change size only when typing pauses, so words do not jump.
- Status says "Saving", "Draft saved" or "Not saved. Try again."
- Existing post: the strong button says "Publish changes", and the status says "Changes saved, not public yet".
- Cover image is optional. When added, the dashed box shows the picture with Change and Remove, and asks for a short description.

**Published.** Amber sheet, `tada`, the bird leaving top right. "It's out.", then See your post and Copy link.

**Profile.** Initial, name, one-line bio, Follow, posts. Email is never shown. Your own page has Edit profile instead of Follow, and tabs Posts, Drafts, Saved. Only you can see Drafts and Saved.

**Settings.** Four sheets on one page: Profile, Privacy, Password and sign-in, Your data. The list at the left jumps to each. Your email appears here only, to you. Delete account asks for the password (or Google sign-in) first.

**Nothing found.** Amber sheet, `curious`, the search words repeated, Clear search, tags to try.

**Page not found.** Amber sheet, `surprised`, one button to all posts. A hidden post shows this page to everyone except its author and the admin.

| Width | What changes |
|---|---|
| 1220 and up (1440 picture) | Full layout above |
| 901 to 1219 | Post side columns become rows: author above the sheet, actions below. Editor extras move below. At 1000 and below, the settings and admin list becomes a scrolling row and admin tables become short blocks |
| 601 to 900 (768) | Search becomes an icon. Notes 2 per row, pages full width. Sign in stacks |
| 600 and below (375) | One column. Write is icon only (keeps its label for screen readers). Previews show 4 lines |
| below 360 | Logo word hides |

Touch targets are at least 44 by 44px, except links inside text and the footer links (give those 44px of height in production).

## 8. Admin

Only the owner sees the Admin link, in the menu on their own page. Everyone else gets "Page not found". The server must check this on every request; hiding the link is not protection.

Calm and dense: same sheets, small text, thin rules, no Mero except the logo. List at the left, content at the right.

| Section | What it does |
|---|---|
| Overview | items waiting, new users, posts and comments in 7 days, switches, latest activity |
| Posts | search, filter (All, Hidden, Featured, Reported), Feature, Hide, Show again |
| Old posts | posts without an owner: link to an account, or leave as is. Nothing here is deleted automatically |
| Comments | read, hide, show again |
| Reports | the reported item, the reason, then Hide or Dismiss |
| Users | search, Pause, Let back in |
| Tags | rename, merge one into another; shows how many posts change before saving |
| Site switches | new sign-ups, comments, notice at the top |
| Activity log | who did what and when; cannot be edited |

Rules:
- **Hide is the normal action** and can always be undone. It asks for a short reason, which the author sees.
- **Delete forever** exists only inside a post that is already hidden. It is a plain text button, inactive until the exact title is typed.
- **Drafts are private.** The admin cannot open them and the page says so.
- Pausing a user stops them posting and commenting. Their posts stay up unless hidden separately.
- Switches ask "Turn off new sign-ups?" before changing.

Drawn: Overview and Posts. The other sections reuse the same rows.

## 9. Mero

| Where | Picture |
|---|---|
| Logo | drawn head, open eyes. Never redraw it |
| Home greeting, signed out only | `sit` |
| Sign in | `hello` |
| Empty search or saved list | `curious` |
| No drafts | `sleeping` |
| Published | `tada` |
| Page not found | `surprised` |
| Delete box | `peek` |

- Never beside the text of a post. The delete box may cover one. One picture per screen at most, besides the logo.
- Always on amber paper, standing on the bottom outline. The files have about 14px of empty space below her; `translate: 0 calc(3.4% - 3px)` corrects it for `hello`.
- On light paper the cut-outs show a thin amber-brown fringe up close. On amber it does not show.
- The files are 317 to 468px tall, so show them at half that height or less if they must be crisp on high-density screens. Larger originals would be better for sign in.
- Empty `alt` when decorative.

## 10. Motion

| Moment | Motion |
|---|---|
| Hover on a sheet | 180ms, `cubic-bezier(.2,.8,.3,1)`; the fold swaps at once, like two drawn frames |
| Press | 80ms, down 2px |
| Clap | the two paws part by 2px, meet and turn amber, 220ms |
| Save | fold swaps to the big fold for 90ms, then settles in amber |
| Theme switch | instant |

**Publish: the sheet becomes a paper bird.** Drawings: `mockups/publish-storyboard.svg`. Total 1.6s, plays once the server has confirmed the post.

| Time | Frame |
|---|---|
| 0 to 200ms | 1. Sheet shrinks to 160px in the centre, lifted shadow |
| 200 to 440ms | 2. Folds corner to corner |
| 440 to 680ms | 3. Folds again into a kite |
| 680 to 900ms | 4. Opens as a bird |
| 900 to 1600ms | 5. Flies off top right on a curve, `cubic-bezier(.5,0,.8,.4)`, swapping wings up and down every 120ms |

Frames 1 to 4 are swapped drawings with a 6-degree tilt between them, not a 3D effect. Then the amber sheet appears: `tada`, "It's out.", then See your post and Copy link. Move focus to that heading. Any key or tap skips the animation. If publishing fails, the sheet stays put and shows the error.

**Reduced motion.** No bird, no lift movement, no clap or save animation. States change at once and the published sheet appears directly.

## 11. Do and don't

| Do | Don't |
|---|---|
| Let one sentence fill its sheet | Pad short posts with cover images or boxes |
| Use amber for actions, saved, current and Mero | Add a second accent or amber text on light |
| Fold posts, Mero's sheet, forms and strong buttons | Fold fields, tags, quiet buttons or avatars |
| Leave empty desk | Fill gaps with side panels |
| Use short plain words: Write, Save, Follow | Use slogans or emojis |
| Use flat colour and drawn lines | Use glass, glow, gradients, blur or 3D |
