import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { shortDate } from "./dates";
import { drawable } from "./drawable";
import { isOneLine } from "./posts/card";

/**
 * The 1200x630 pictures in link previews: a sheet of paper on the desk. They are drawn by
 * next/og, which needs its own styles (no CSS files), TTF fonts and PNG pictures. The
 * files are in assets/preview; the sheets were drawn with design/mockups/gen-shapes.js.
 */

export const SIZE = { width: 1200, height: 630 };

const asset = (name: string) => readFile(path.join(process.cwd(), "assets", "preview", name));
const dataUrl = (type: string, file: Buffer) => `data:${type};base64,${file.toString("base64")}`;

async function draw(
  sheet: "sheet" | "sheet-amber",
  inside: React.ReactNode,
  headers?: Record<string, string>,
) {
  const [paper, display, body] = await Promise.all([
    asset(`${sheet}.svg`),
    asset("grandstander.ttf"),
    asset("atkinson-600.ttf"),
  ]);
  return new ImageResponse(
    <div style={{ display: "flex", width: "100%", height: "100%", background: "#dde6ef", color: "#1e1813" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={dataUrl("image/svg+xml", paper)}
        alt=""
        width={1130}
        height={564}
        style={{ position: "absolute", left: 38, top: 34 }}
      />
      {inside}
    </div>,
    {
      ...SIZE,
      headers,
      fonts: [
        { name: "Grandstander", data: display, weight: 700 },
        { name: "Atkinson", data: body, weight: 600 },
      ],
    },
  );
}

/** The site's own picture: the greeting from the home page. */
export async function sitePicture(headers?: Record<string, string>) {
  const mero = await asset("mero-sit.png");
  return draw(
    "sheet-amber",
    <div style={{ display: "flex", flexDirection: "column", padding: "118px 0 0 100px" }}>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          fontFamily: "Grandstander",
          fontSize: 88,
          lineHeight: 1.05,
        }}
      >
        <span>Write one line.</span>
        <span>Or a whole page.</span>
      </div>
      {await siteName(72)}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={dataUrl("image/png", mero)}
        alt=""
        width={277}
        height={330}
        style={{ position: "absolute", left: 830, top: 263 }}
      />
    </div>,
    headers,
  );
}

const siteName = async (top: number) => {
  const logo = await readFile(path.join(process.cwd(), "assets", "logo.svg"));
  return (
    <div style={{ display: "flex", alignItems: "center", marginTop: top }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={dataUrl("image/svg+xml", logo)} alt="" width={64} height={64} />
      <span style={{ fontFamily: "Grandstander", fontSize: 38, marginLeft: 16, paddingTop: 8 }}>
        miniblogs
      </span>
    </div>
  );
};

type PicturePost = {
  title: string;
  preview: string;
  textLength: number;
  author: string;
  publishedAt: string;
};

/** One-line posts show their words, longer ones their title. */
export async function postPicture(post: PicturePost, headers?: Record<string, string>) {
  const oneLine = post.textLength > 0 && isOneLine(post.textLength);
  const title = drawable(post.title);
  const big = oneLine ? drawable(post.preview) : title;
  // Letters our fonts do not have: better the site's picture than empty boxes.
  if (!big) return sitePicture(headers);

  const length = [...big].length;
  const longest = Math.max(...big.split(" ").map((word) => [...word].length));
  const size =
    length <= 24 && longest <= 14 ? 124 : length <= 60 && longest <= 18 ? 92 : length <= 90 ? 74 : 60;
  const author = drawable(post.author);

  return draw(
    "sheet",
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width: 1168,
        height: 586,
        padding: "88px 100px 30px",
      }}
    >
      {oneLine && title && (
        <div
          style={{ fontFamily: "Atkinson", fontSize: 32, marginBottom: 26, display: "block", lineClamp: 1 }}
        >
          {title}
        </div>
      )}
      <div
        style={{
          display: "block",
          fontFamily: "Grandstander",
          fontSize: size,
          lineHeight: 1.08,
          letterSpacing: "-0.01em",
          wordBreak: "break-word",
          textWrap: "balance",
          lineClamp: size === 124 ? 2 : size === 92 ? 3 : 4,
        }}
      >
        {big}
      </div>
      <div style={{ display: "flex", alignItems: "center", marginTop: "auto", paddingRight: 80 }}>
        {await siteName(0)}
        <span style={{ fontFamily: "Atkinson", fontSize: 28, color: "#514d4b", marginLeft: "auto" }}>
          {[author, shortDate(post.publishedAt)].filter(Boolean).join(", ")}
        </span>
      </div>
    </div>,
    headers,
  );
}
