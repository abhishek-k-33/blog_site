import { cleanGif, MAX_PICTURE } from "./picture";

/** Runs in the browser. The longest side of a picture in a post, in pixels. */
const LONGEST = 1600;

const CANNOT = "We could not open this picture. Use a JPG, PNG, WebP or GIF.";

/**
 * Makes a picture ready to send. Drawing it again also removes what the camera wrote into
 * the file, such as the place where it was taken.
 */
export async function shrinkPicture(file: Blob): Promise<{ picture: Blob } | { problem: string }> {
  if (file.type === "image/svg+xml") return { problem: CANNOT };
  if (file.type === "image/gif") {
    const gif = cleanGif(new Uint8Array(await file.arrayBuffer()));
    if (gif && gif.frames > 1) {
      return gif.bytes.length > MAX_PICTURE
        ? { problem: "This moving picture is too big. It can be at most 4 MB." }
        : { picture: new Blob([gif.bytes as Uint8Array<ArrayBuffer>], { type: "image/gif" }) };
    }
  }

  const image = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  if (!image) return { problem: CANNOT };
  try {
    const canvas = document.createElement("canvas");
    const paint = canvas.getContext("2d");
    for (let longest = LONGEST; paint && longest > 400; longest *= 0.75) {
      const scale = Math.min(1, longest / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      paint.imageSmoothingQuality = "high";
      paint.drawImage(image, 0, 0, canvas.width, canvas.height);
      let picture = await toBlob(canvas, "image/webp");
      // Safari cannot write WebP and gives a PNG back. A JPEG has no see-through parts: put white behind.
      if (picture?.type !== "image/webp") {
        paint.globalCompositeOperation = "destination-over";
        paint.fillStyle = "#fff";
        paint.fillRect(0, 0, canvas.width, canvas.height);
        picture = await toBlob(canvas, "image/jpeg");
      }
      if (picture && picture.size <= MAX_PICTURE) return { picture };
    }
    return { problem: CANNOT };
  } finally {
    image.close();
  }
}

const toBlob = (canvas: HTMLCanvasElement, type: string) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.85));
