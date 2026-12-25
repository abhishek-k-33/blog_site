import { expect, it } from "vitest";
import { mustWait, parseFlow } from "./flow";

it("reads its own cookie and shrugs off broken or changed ones", () => {
  const flow = { kind: "signup", email: "a@example.com", next: "/write", sentAt: 5 } as const;
  expect(parseFlow(JSON.stringify(flow))).toEqual(flow);
  expect(parseFlow(JSON.stringify({ ...flow, next: "//evil.example" }))?.next).toBe("/");
  for (const bad of [undefined, "", "{", "null", '{"kind":"admin"}']) expect(parseFlow(bad)).toBeNull();
});

it("waits a minute between two emails to the same address", () => {
  const flow = { kind: "reset", email: "a@example.com", next: "/", sentAt: 1_000_000 } as const;
  expect(mustWait(flow, "a@example.com", 1_059_000)).toBe(true);
  expect(mustWait(flow, "a@example.com", 1_061_000)).toBe(false);
  expect(mustWait(flow, "b@example.com", 1_001_000)).toBe(false);
  expect(mustWait({ ...flow, sentAt: 9e15 }, "a@example.com", 1_001_000)).toBe(false);
  expect(mustWait(null, "a@example.com", 0)).toBe(false);
});
