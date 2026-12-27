import { expect, it } from "vitest";
import { fileName, readAll } from "./export";

const rows = Array.from({ length: 7 }, (_, i) => i + 1);
const last = (page: number[]) => page[page.length - 1];

it("reads to the end, also when the server gives fewer rows than asked", async () => {
  const asked: (number | null)[] = [];
  const all = await readAll<number>(
    "rows",
    async (after) => {
      asked.push(after);
      return { data: rows.filter((n) => n > (after ?? 0)).slice(0, 3), error: null };
    },
    last,
  );
  expect(all).toEqual(rows);
  expect(asked).toEqual([null, 3, 6, 7]);
});

it("gives nothing at all when a later page fails", async () => {
  const page = async (after: number | null) =>
    after ? { data: null, error: { code: "57014", message: "secret words" } } : { data: [1], error: null };
  await expect(readAll<number>("claps", page, last)).rejects.toThrow("miniblogs: export, claps (57014)");
  await expect(readAll("claps", async () => ({ data: null, error: null }), last)).rejects.toThrow();
});

it("asks for less when a page is too big, and goes on from there", async () => {
  const asked: [number | null, number][] = [];
  const all = await readAll<number>(
    "posts",
    async (after, size) => {
      asked.push([after, size]);
      const found = rows.filter((n) => n > (after ?? 0)).slice(0, size);
      // The fifth is so big that it only comes alone.
      if (size > 1 && found.includes(5)) return { data: null, error: { message: "timeout" } };
      return { data: found, error: null };
    },
    last,
    [3, 1],
  );
  expect(all).toEqual(rows);
  expect(asked).toEqual([[null, 3], [3, 3], [3, 1], [4, 1], [5, 1], [6, 1], [7, 1]]); // prettier-ignore
  const never = async () => ({ data: null, error: { message: "timeout" } });
  await expect(readAll("posts", never, last, [3, 1])).rejects.toThrow("posts (timeout)");
});

it("makes a file name that is safe in a header", () => {
  const day = new Date("2026-12-27T10:00:00Z");
  expect(fileName("paper_moth", day)).toBe("miniblogs-paper_moth-2026-12-27.json");
  expect(fileName('a"\r\nb/..', day)).toBe("miniblogs-ab-2026-12-27.json");
});
