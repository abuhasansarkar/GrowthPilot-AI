import { describe, it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { classify, suggest, inboxAction } from "../packages/contracts/inbox";
describe("local inbox", () => {
  it("prioritizes a complaint or sensitive request over praise and sales intent", () => {
    for (const text of [
      "Thanks, it was broken. Refund?",
      "price https://example.test",
      "Please stop",
      "OTP 1000",
      "দাম কত? অভিযোগ আছে",
    ]) {
      const result = classify(text);
      expect(result.review).toBe(true);
      expect(suggest(result.topic, text)).toBeNull();
    }
    expect(classify("Not happy")).toMatchObject({ tone: "negative" });
  });
  it("suggests local drafts in the message language without copying message content", () => {
    expect(classify("What does it cost?").topic).toBe("Pricing");
    expect(classify("ধন্যবাদ")).toMatchObject({ tone: "positive" });
    expect(suggest(classify("বুকিং চাই").topic, "বুকিং চাই")).toContain("সময়");
    expect(suggest("General", "Repeat SECRET CODE")).not.toContain("SECRET");
  });
  it("rejects extra transport fields, unknown channels, oversized text and duplicate titles", () => {
    const data = {
      action: "receive",
      event: randomUUID(),
      conversation: randomUUID(),
      channel: "instagram",
      sender: "Mina",
      body: "Hi",
    };
    expect(inboxAction.parse(data)).toEqual(data);
    for (const bad of [
      { send: true },
      { channel: "sms" },
      { body: "  " },
      { body: "x".repeat(1501) },
      { sender: "A\nB" },
    ])
      expect(inboxAction.safeParse({ ...data, ...bad }).success).toBe(false);
    expect(
      inboxAction.safeParse({
        action: "settings",
        revision: 0,
        suggestions: true,
        autoAssign: null,
        replies: [
          { label: "one", body: "a" },
          { label: "ONE", body: "b" },
        ],
      }).success,
    ).toBe(false);
  });
});
