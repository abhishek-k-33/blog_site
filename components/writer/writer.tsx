"use client";

import { useEffect, useRef, useState } from "react";
import type { Draft } from "@/lib/writing/draft";
import { wordsOf } from "@/lib/writing/words";
import { DeletePost } from "../delete-post";
import { Message } from "../message";
import { DiscardBox } from "./discard-box";
import { CoverField, TagField } from "./extras";
import { load } from "./load";
import { FoundNotice, LossyNotice, ProblemNotice } from "./notices";
import { PaperBird } from "./paper-bird";
import type { RichText } from "./rich-text";
import { LinkField, PictureField } from "./text-fields";
import { Toolbar } from "./toolbar";
import { useOpenEditor } from "./use-open-editor";
import { usePictures } from "./use-pictures";
import { usePublishing } from "./use-publishing";
import { useServerPost, type Post } from "./use-server-post";
import { useWriting } from "./use-writing";
import { WriterBar } from "./writer-bar";

type Props = {
  /** The account this page was opened with. */
  userId: string;
  /** Null for a new post. */
  post: Post | null;
  /** Already cleaned. */
  draft: Draft;
  /** The old post holds things that this site cannot show. */
  losesParts: boolean;
  /** A new one for every time the server makes this page. */
  drawn?: string;
};

/** The page to write on. What it does is in the hooks; this puts them together and draws it. */
export function Writer({ userId, post, draft, losesParts, drawn }: Props) {
  const [said, setSaid] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [asking, setAsking] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);

  const title = useRef<HTMLTextAreaElement>(null);
  /** The title when Enter was pressed before the editor was there. What comes after it belongs in the text. */
  const titleAtEnter = useRef<string | null>(null);
  const textFiles = useRef<HTMLInputElement>(null);
  const coverFile = useRef<HTMLInputElement>(null);
  const focusTitle = () => title.current?.focus();

  const server = useServerPost(userId, post);
  const { savedId, published, waiting } = server;
  const writing = useWriting({ server, post, draft, losesParts, say: setSaid });
  const { fields, change, tools, textState, lossy, save, copy } = writing;
  const pictures = usePictures({ server, writing, setProblem });
  const { adding } = pictures;
  const publishing = usePublishing({
    server,
    writing,
    adding: adding.text + adding.cover > 0,
    focusTitle,
    setProblem,
  });
  const { busy, out, locked, titleProblem } = publishing;

  useEffect(() => tools?.setEditable(!locked), [tools, locked]);

  const addToText = (files: File[], at?: number) => {
    if (!locked) pictures.addToText(files, at);
  };

  const start = (rich: RichText) => {
    writing.open(rich);
    const ended = titleAtEnter.current;
    if (ended !== null && !losesParts && rich.complete) {
      const typed = writing.latest().title;
      rich.focus();
      if (typed.startsWith(ended) && typed !== ended) {
        rich.type(typed.slice(ended.length));
        change({ title: ended });
      }
    } else if (!post) focusTitle();
  };

  const { isOld, holder } = useOpenEditor({
    server,
    writing,
    pictures,
    isNew: !post,
    html: draft.content,
    drawn,
    onReady: start,
    onFiles: addToText,
    onLinkKey: () => setLinkOpen(true),
    setProblem,
  });

  const copyText = async (other: Draft | null) => {
    writing.pull();
    const { title, content } = other ?? writing.latest();
    try {
      await navigator.clipboard.writeText(`${title}\n\n${wordsOf(content)}`.trim());
      setSaid(other ? "The newer text is copied" : "Your text is copied");
      setProblem(null);
      setCopied(true);
    } catch {
      setProblem("We could not copy it. Select the text and copy it yourself.");
    }
  };

  // Never the old words, not even for a moment. The page is being loaded again.
  if (isOld) return <main className="wrap studio" aria-busy="true" />;

  return (
    <div
      className="contents"
      onClickCapture={(event) => {
        const link = (event.target as Element).closest("a");
        if (!link || link.target || event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        // A link in the text is text: a click puts the cursor there.
        if (!link.closest(".draft-words")) load(link.href);
      }}
    >
      <WriterBar
        save={save}
        published={published}
        waiting={waiting}
        ready={tools !== null}
        lossy={lossy}
        busy={busy}
        onRetry={() => writing.saver()?.retry()}
        onPreview={publishing.preview}
        onPublish={publishing.publish}
      />

      <main className="wrap studio">
        <h1 className="sr-only">{post ? "Edit your post" : "Write a post"}</h1>
        <p role="status" className="sr-only">
          {said}
        </p>
        <div className="min-w-0">
          <div className="studio-top">
            {lossy && <LossyNotice id={savedId} published={published} onEdit={writing.editAnyway} />}
            {save?.problem && (
              <ProblemNotice
                problem={save.problem}
                onKeepMine={() => writing.saver()?.keepMine()}
                onLoadNewer={() => {
                  if (save.problem?.status === "newer") {
                    writing.showSaved(save.problem.version, save.problem.draft, save.problem.losesParts);
                  }
                }}
                onCopy={copyText}
                onRetry={() => writing.saver()?.retry()}
                onStartOver={writing.startOver}
              />
            )}
            {copy && !lossy && !save?.problem && (
              <FoundNotice
                copy={copy}
                words={[copy.draft.title, wordsOf(copy.draft.content)]
                  .filter(Boolean)
                  .join(" ")
                  .slice(0, 100)}
                older={copy.version < (post?.version ?? 0)}
                onUse={() => {
                  writing.restoreCopy();
                  focusTitle();
                }}
                onDrop={writing.dropCopy}
              />
            )}
            {(problem || (copied && save?.problem)) && (
              <div className="studio-line">
                <Message tone={problem ? "error" : "info"}>{problem ?? "Copied."}</Message>
                {problem && (
                  <button type="button" className="link" onClick={() => setProblem(null)}>
                    OK
                  </button>
                )}
              </div>
            )}
            <Toolbar
              text={tools}
              state={textState}
              disabled={locked}
              linkOpen={linkOpen}
              onLink={() => setLinkOpen(!linkOpen)}
              onPicture={() => textFiles.current?.click()}
            />
            {linkOpen && tools && (
              <LinkField text={tools} current={textState?.link ?? null} onClose={() => setLinkOpen(false)} />
            )}
            {textState?.picture && tools && !linkOpen && !locked && (
              <PictureField text={tools} alt={textState.picture.alt} />
            )}
            {adding.text > 0 && (
              <p className="studio-line" role="status">
                Adding the picture
                <span className="dots" aria-hidden="true" />
              </p>
            )}
          </div>

          <section className="sheet draft" aria-label="Your sheet">
            <div className="draft-title" data-text={fields.title}>
              <textarea
                ref={title}
                rows={1}
                aria-label="Title"
                placeholder="Title"
                autoComplete="off"
                enterKeyHint="next"
                value={fields.title}
                readOnly={lossy || busy === "publish"}
                aria-invalid={titleProblem || undefined}
                aria-describedby={titleProblem ? "title-problem" : undefined}
                onChange={({ target }) => {
                  publishing.forgetTitleProblem();
                  change({ title: target.value.replace(/[\r\n]+/g, " ") });
                }}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                  event.preventDefault();
                  const rich = writing.text();
                  if (rich) rich.focus();
                  else titleAtEnter.current ??= writing.latest().title;
                }}
              />
            </div>
            {titleProblem && (
              <p id="title-problem" className="title-problem" role="alert">
                Give your post a title first.
              </p>
            )}
            <div
              className="draft-words"
              data-empty={(textState?.empty ?? !draft.content) || undefined}
              aria-busy={!tools}
              onClick={(event) => event.target === event.currentTarget && writing.text()?.focus()}
            >
              {/* The words themselves until the editor is ready. Cleaned on the server. */}
              {!tools && (
                <div className="ProseMirror prose" dangerouslySetInnerHTML={{ __html: draft.content }} />
              )}
              <div ref={holder} className="contents" />
            </div>
            <p id="words-hint" className="sr-only">
              Press Control and B for bold, I for italic, K for a link.
            </p>
          </section>
        </div>

        <aside className="extras" aria-label="Tags and cover image">
          <TagField draft={fields} disabled={locked} onChange={change} />
          <CoverField
            draft={fields}
            disabled={locked}
            busy={adding.cover > 0}
            onChange={change}
            onChoose={() => coverFile.current?.click()}
          />
          {savedId && save?.problem?.status !== "gone" && (
            <div className="pair">
              {published && waiting && (
                <button type="button" className="btn" disabled={locked} onClick={() => setAsking(true)}>
                  Discard changes
                </button>
              )}
              <DeletePost
                userId={userId}
                id={savedId}
                title={fields.title}
                draft={!published}
                comments={post?.comments ?? 0}
                onDeleted={() => writing.saver()?.stop()}
              />
            </div>
          )}
        </aside>

        <input
          ref={textFiles}
          type="file"
          accept="image/*"
          multiple
          hidden
          aria-label="Pictures for the text"
          onChange={({ target }) => {
            addToText([...(target.files ?? [])]);
            target.value = "";
          }}
        />
        <input
          ref={coverFile}
          type="file"
          accept="image/*"
          hidden
          aria-label="Cover image file"
          onChange={({ target }) => {
            if (target.files?.[0]) pictures.addCover(target.files[0]);
            target.value = "";
          }}
        />
      </main>

      {asking && (
        <DiscardBox
          server={server}
          writing={writing}
          say={setSaid}
          onNoWayBack={focusTitle}
          onClose={() => setAsking(false)}
        />
      )}
      {out === "flying" && <PaperBird onEnd={publishing.land} />}
      {out === "landed" && !published && <div className="bird-sky" aria-hidden="true" />}
    </div>
  );
}
