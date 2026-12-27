"use client";

import { useEffect, useRef, useState } from "react";
import { linkFrom } from "@/lib/writing/links";
import type { RichText } from "./rich-text";

type FieldProps = { text: RichText };

/** Where a link goes. Stands under the toolbar, so the words it is for stay in view. */
export function LinkField({
  text,
  current,
  onClose,
}: FieldProps & { current: string | null; onClose: () => void }) {
  const [typed, setTyped] = useState(current ?? "");
  const [wrong, setWrong] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.select(), []);

  const close = () => {
    onClose();
    text.focus();
  };
  const use = () => {
    const href = linkFrom(typed);
    if (!href) {
      setWrong(true);
      input.current?.focus();
      return;
    }
    text.setLink(href, typed.trim());
    onClose();
  };
  return (
    <form
      className="studio-field"
      onSubmit={(event) => {
        event.preventDefault();
        use();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") close();
      }}
    >
      <label htmlFor="link">Link address</label>
      <input
        ref={input}
        id="link"
        className="input"
        inputMode="url"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        placeholder="https://"
        value={typed}
        aria-invalid={wrong || undefined}
        aria-describedby={wrong ? "link-problem" : undefined}
        onChange={({ target }) => {
          setTyped(target.value);
          setWrong(false);
        }}
      />
      <button type="submit" className="btn">
        {current ? "Change link" : "Add link"}
      </button>
      {current ? (
        <button
          type="button"
          className="btn"
          onClick={() => {
            text.removeLink();
            onClose();
          }}
        >
          Remove
        </button>
      ) : (
        <button type="button" className="btn" onClick={close}>
          Cancel
        </button>
      )}
      {wrong && (
        <p id="link-problem" role="alert">
          Write a web address, like example.com.
        </p>
      )}
    </form>
  );
}

/** The description of the chosen picture. It is part of the text, so it is saved like the rest. */
export function PictureField({ text, alt }: FieldProps & { alt: string }) {
  return (
    <div className="studio-field">
      <label htmlFor="alt">What is in the picture?</label>
      <input
        id="alt"
        className="input"
        value={alt}
        maxLength={300}
        autoComplete="off"
        aria-describedby="alt-hint"
        onChange={({ target }) => text.describePicture(target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== "Escape") return;
          event.preventDefault();
          text.focus();
        }}
      />
      <button type="button" className="btn" onClick={text.removePicture}>
        Remove picture
      </button>
      <p id="alt-hint">For people who cannot see it. You can leave it empty.</p>
    </div>
  );
}
