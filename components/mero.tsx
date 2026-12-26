import curious from "@/assets/mero/curious.webp";
import hello from "@/assets/mero/hello.webp";
import peek from "@/assets/mero/peek.webp";
import sit from "@/assets/mero/sit.webp";
import sleeping from "@/assets/mero/sleeping.webp";
import surprised from "@/assets/mero/surprised.webp";
import tada from "@/assets/mero/tada.webp";

const POSES = { curious, hello, peek, sit, sleeping, surprised, tada };
export type Pose = keyof typeof POSES;

/**
 * Mero, always on amber paper and at most once per screen (DESIGN.md, part 9).
 * A plain img instead of next/image: the files are already small, and next/image
 * writes inline styles that our Content-Security-Policy blocks.
 */
export function Mero({ pose, alt = "" }: { pose: Pose; alt?: string }) {
  const { src, width, height } = POSES[pose];
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      width={width}
      height={height}
      alt={alt}
      // Next.js sends the "page not found" page along with every page. Lazy keeps its
      // picture from being downloaded each time. The same for the box that asks before deleting.
      loading={pose === "surprised" || pose === "peek" ? "lazy" : "eager"}
    />
  );
}
