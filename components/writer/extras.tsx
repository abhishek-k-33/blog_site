"use client";

import { useRef, useState } from "react";
import type { Draft } from "@/lib/writing/draft";
import { LIMITS } from "@/lib/writing/draft";
import { addTags } from "@/lib/writing/tags";
import { Icon } from "../icon";

type Props = { draft: Draft; disabled: boolean; onChange: (part: Partial<Draft>) => void };

export function TagField({ draft: { tags }, disabled, onChange }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [news, setNews] = useState("");

  const add = (text: string) => {
    const result = addTags(tags, text);
    if (result.tags.length > tags.length) {
      onChange({ tags: result.tags });
      setNews(`Added ${result.tags.slice(tags.length).join(", ")}`);
    }
    setProblem(result.problem);
    setTyped(result.problem ? text : "");
  };

  return (
    <div>
      <label className="extra-name" htmlFor="tag">
        Tags
      </label>
      <input
        ref={input}
        id="tag"
        className="input"
        placeholder="Add a tag"
        autoComplete="off"
        enterKeyHint="done"
        value={typed}
        disabled={disabled}
        aria-invalid={problem ? true : undefined}
        aria-describedby={problem ? "tag-problem" : "tag-hint"}
        onChange={({ target: { value } }) => {
          setProblem(null);
          if (/[,\n]/.test(value)) add(value);
          else setTyped(value);
        }}
        onKeyDown={(event) => {
          // Not while a Japanese or Chinese word is being put together.
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          add(typed);
        }}
        // Somebody who types a tag and goes on to "Publish" means it.
        onBlur={() => typed.trim() && add(typed)}
      />
      {problem ? (
        <p id="tag-problem" className="mt-1.5 font-semibold text-error" role="alert">
          {problem}
        </p>
      ) : (
        <p id="tag-hint" className="sr-only">
          Press Enter after each tag.
        </p>
      )}
      <p className="sr-only" role="status">
        {news}
      </p>
      {tags.length > 0 && (
        <ul className="words" aria-label="Tags of this post">
          {tags.map((tag) => (
            <li key={tag}>
              <button
                type="button"
                aria-label={`Remove tag ${tag}`}
                disabled={disabled}
                onClick={() => {
                  onChange({ tags: tags.filter((other) => other !== tag) });
                  setNews(`Removed ${tag}`);
                  setProblem(null);
                  input.current?.focus();
                }}
              >
                {tag}
                <Icon name="close" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type CoverProps = Props & { busy: boolean; onChoose: () => void };

export function CoverField({
  draft: { coverUrl, coverAlt },
  disabled,
  busy,
  onChange,
  onChoose,
}: CoverProps) {
  const choose = useRef<HTMLButtonElement>(null);
  return (
    <div role="group" aria-labelledby="cover-name">
      <p id="cover-name" className="extra-name">
        Cover image
      </p>
      {coverUrl ? (
        <>
          <div className="drop drop-full">
            {/* eslint-disable-next-line @next/next/no-img-element -- next/image writes inline styles */}
            <img src={coverUrl} alt={coverAlt} referrerPolicy="no-referrer" />
          </div>
          <div className="mt-3 mb-4 flex gap-3">
            <button
              type="button"
              className="btn"
              disabled={disabled}
              aria-disabled={busy || undefined}
              onClick={onChoose}
            >
              {busy ? "Adding" : "Change"}
              {busy && <span className="dots" aria-hidden="true" />}
            </button>
            <button
              type="button"
              className="btn"
              disabled={disabled}
              onClick={() => {
                onChange({ coverUrl: null, coverAlt: "" });
                setTimeout(() => choose.current?.focus());
              }}
            >
              Remove
            </button>
          </div>
          <label className="extra-name" htmlFor="cover-alt">
            Short description
          </label>
          <input
            id="cover-alt"
            className="input"
            value={coverAlt}
            maxLength={LIMITS.coverAlt}
            disabled={disabled}
            aria-describedby="cover-hint"
            onChange={({ target }) => onChange({ coverAlt: target.value })}
          />
          <p id="cover-hint" className="hint">
            For people who cannot see the picture. You can leave it empty.
          </p>
        </>
      ) : (
        <>
          <button
            ref={choose}
            type="button"
            className="drop"
            disabled={disabled}
            aria-disabled={busy || undefined}
            aria-describedby="cover-hint"
            onClick={() => !busy && onChoose()}
          >
            <Icon name="image" />
            {busy ? "Adding the picture" : "Choose a picture"}
            {busy && <span className="dots" aria-hidden="true" />}
          </button>
          <p id="cover-hint" className="hint">
            Optional. Short posts look good without one.
          </p>
        </>
      )}
    </div>
  );
}
