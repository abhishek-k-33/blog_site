import { expect, it } from "vitest";
import { mustWait, mustWaitToChange, parseFlow } from "./flow";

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

it("waits a minute between two changes of the address, whatever the new address is", () => {
  const flow = { kind: "email", next: "/settings", sentAt: 1_000_000 } as const;
  expect(mustWaitToChange(flow, 1_059_000)).toBe(true);
  expect(mustWaitToChange(flow, 1_061_000)).toBe(false);
  expect(mustWaitToChange({ ...flow, kind: "reset" }, 1_001_000)).toBe(false);
  expect(mustWaitToChange(null, 1_001_000)).toBe(false);
});

it("keeps only a real account id for the way back from Google", () => {
  const user = "a0000000-0000-4000-8000-000000000001";
  expect(parseFlow(JSON.stringify({ kind: "delete", user }))?.user).toBe(user);
  expect(parseFlow('{"kind":"delete","user":"somebody"}')).toBeNull();
});
