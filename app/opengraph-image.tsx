import { SIZE, sitePicture } from "@/lib/preview-picture";

export const size = SIZE;
export const contentType = "image/png";
export const alt = "miniblogs, with Mero the cat";

/** The preview of the site itself. Made once, when the site is built. */
export default function SitePicture() {
  return sitePicture();
}
