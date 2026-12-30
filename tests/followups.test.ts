import { it, expect } from "vitest";
import {
  signup,
  steps,
  initial,
  command,
  choice,
} from "../packages/contracts/followups";
it("requires separate explicit permission and a synthetic Mailpit recipient", () => {
  expect(
    signup.parse({ email: " Demo@EXAMPLE.TEST ", optIn: true }).email,
  ).toBe("demo@example.test");
  for (const payload of [
    { email: "a@example.test", consent: true },
    { email: "a@example.test", optIn: false },
    { email: "a@example.org", optIn: true },
    { email: "a@example.test, b@example.test", optIn: true },
  ])
    expect(signup.safeParse(payload).success).toBe(false);
});
it("bounds follow-up steps, header values and waits", () => {
  expect(steps.parse(initial)).toEqual(initial);
  for (const invalid of [
    [],
    [...initial, ...initial],
    [initial[0], initial[0]],
    [{ ...initial[0], body: " " }],
    [{ ...initial[0], minutes: -1 }],
    [{ ...initial[0], minutes: 43201 }],
    [{ ...initial[0], subject: "Test\r\nBcc: team" }],
  ])
    expect(steps.safeParse(invalid).success).toBe(false);
  expect(
    command.safeParse({
      action: "save",
      active: true,
      steps: initial,
      revision: 0,
      live: true,
    }).success,
  ).toBe(false);
  expect(choice.safeParse({ action: "confirm", token: "yes" }).success).toBe(
    false,
  );
});
