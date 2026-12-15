import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyResendSignature } from "@/lib/email/adapters/resend";
import { parseWebhookEvents } from "@/lib/email/webhooks";

const secret = "whsec_" + Buffer.from("test-secret-key-123").toString("base64");

function sign(id: string, ts: string, body: string) {
  const key = Buffer.from(secret.slice(6), "base64");
  return "v1," + createHmac("sha256", key).update(`${id}.${ts}.${body}`).digest("base64");
}

describe("resend webhooks", () => {
  const body = JSON.stringify({
    type: "email.bounced",
    data: { email_id: "abc", to: ["a@x.com"], bounce: { type: "Permanent" }, tags: { campaignRecipientId: "r1" } },
  });
  it("accepts a valid svix signature", () => {
    const ts = "1700000000";
    const headers = { "svix-id": "msg_1", "svix-timestamp": ts, "svix-signature": sign("msg_1", ts, body) };
    expect(verifyResendSignature(body, headers, secret, 1700000010)).toBe(true);
  });
  it("rejects tampered body and stale timestamps", () => {
    const ts = "1700000000";
    const headers = { "svix-id": "msg_1", "svix-timestamp": ts, "svix-signature": sign("msg_1", ts, body) };
    expect(verifyResendSignature(body + " ", headers, secret, 1700000010)).toBe(false);
    expect(verifyResendSignature(body, headers, secret, 1700009999)).toBe(false);
  });
  it("maps events", () => {
    const [e] = parseWebhookEvents("resend", JSON.parse(body));
    expect(e).toMatchObject({ type: "bounced", email: "a@x.com", providerMessageId: "abc", bounceType: "hard", campaignRecipientId: "r1" });
    expect(parseWebhookEvents("resend", { type: "email.sent", data: { to: ["a@x.com"] } })).toEqual([]);
  });
});
