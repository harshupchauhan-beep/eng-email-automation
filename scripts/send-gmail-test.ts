import "dotenv/config";
import { resetEnvCache, getEnv } from "../src/lib/env";
import { GmailAdapter } from "../src/lib/email/adapters/gmail";

async function main() {
  resetEnvCache();
  const env = getEnv();
  if (env.EMAIL_PROVIDER !== "gmail") {
    throw new Error(`EMAIL_PROVIDER is ${env.EMAIL_PROVIDER}, expected gmail`);
  }

  const adapter = new GmailAdapter();
  const recipients = ["harshc8179@gmail.com", "harshupchauhan@gmail.com"];

  console.log(`Sending from ${env.EMAIL_FROM_ADDRESS}…`);

  for (const to of recipients) {
    const result = await adapter.send({
      to,
      from: { email: env.EMAIL_FROM_ADDRESS, name: env.EMAIL_FROM_NAME },
      replyTo: env.EMAIL_REPLY_TO,
      subject: "ENG Email Automation — test send",
      html: "<h1>Test email</h1><p>This is a local test from the ENG Email Automation system.</p><p>If you received this, Gmail SMTP is working.</p>",
      text: "Test email\n\nThis is a local test from the ENG Email Automation system.\nIf you received this, Gmail SMTP is working.",
      idempotencyKey: `manual-test-${to}-${Date.now()}`,
      campaignRecipientId: "manual-test",
      campaignSendId: "manual-test",
      unsubscribeUrl: `${env.APP_URL}/unsubscribe/test`,
    });
    console.log(to, result);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
