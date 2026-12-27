"use client";

import type { SaveState } from "@/lib/writing/autosave";
import { NOT_PUBLIC, statusOf } from "@/lib/writing/status";
import { HeaderBar } from "../header-bar";
import { ThemeSwitch } from "../theme-switch";

type Props = {
  save: SaveState | null;
  published: boolean;
  waiting: boolean;
  /** The editor is there. */
  ready: boolean;
  lossy: boolean;
  busy: "publish" | "preview" | null;
  onRetry: () => void;
  onPreview: () => void;
  onPublish: () => void;
};

/** The top of the page: what is saved, Preview and Publish. */
export function WriterBar(props: Props) {
  const { save, published, waiting, ready, lossy, busy, onRetry, onPreview, onPublish } = props;
  const status = statusOf(save, { published, waiting });
  return (
    <HeaderBar>
      <span className="studio-status">
        {status === NOT_PUBLIC ? (
          <>
            <span className="max-phone:hidden">{status}</span>
            <span className="phone:hidden">Saved, not public</span>
          </>
        ) : (
          status
        )}
        {save?.failed && (
          <button type="button" className="link" onClick={onRetry}>
            Try again.
          </button>
        )}
      </span>
      <span className="flex max-phone:hidden">
        <ThemeSwitch />
      </span>
      <button
        type="button"
        className="btn"
        disabled={!ready}
        aria-disabled={busy === "preview" || undefined}
        onClick={onPreview}
      >
        Preview
      </button>
      <button
        type="button"
        className="btn btn-strong"
        disabled={!ready || lossy}
        aria-disabled={busy === "publish" || undefined}
        onClick={onPublish}
      >
        {busy === "publish" ? (
          <>
            Publishing
            <span className="dots" aria-hidden="true" />
          </>
        ) : (
          <span>
            Publish<span className={published ? "max-phone:sr-only" : "hidden"}> changes</span>
          </span>
        )}
      </button>
    </HeaderBar>
  );
}
