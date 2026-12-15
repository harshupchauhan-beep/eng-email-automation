import nodemailer, { type Transporter } from "nodemailer";
import type SMTPTransport from "nodemailer/lib/smtp-transport";
import { getEnv } from "../../env";
import type { EmailProviderAdapter, SendRequest, SendResult } from "../types";

/**
 * Gmail SMTP via App Password (local / low-volume use).
 * Gmail is not designed for bulk marketing and enforces daily send caps.
 */
export class GmailAdapter implements EmailProviderAdapter {
  name = "gmail";
  private transporter: Transporter<SMTPTransport.SentMessageInfo> | null = null;

  private getTransporter() {
    if (this.transporter) return this.transporter;
    const env = getEnv();
    const user = env.GMAIL_USER ?? env.EMAIL_FROM_ADDRESS;
    const pass = env.GMAIL_APP_PASSWORD ?? env.EMAIL_PROVIDER_API_KEY;
    if (!user || !pass) return null;
    this.transporter = nodemailer.createTransport({
      host: env.SMTP_HOST ?? "smtp.gmail.com",
      port: env.SMTP_PORT ?? 465,
      secure: (env.SMTP_PORT ?? 465) === 465,
      auth: { user, pass },
    });
    return this.transporter;
  }

  async send(request: SendRequest): Promise<SendResult> {
    const transporter = this.getTransporter();
    if (!transporter) {
      return {
        ok: false,
        retryable: false,
        category: "PROVIDER_REJECTED",
        error: "Gmail SMTP is not configured (set GMAIL_USER and GMAIL_APP_PASSWORD)",
      };
    }

    try {
      const info = await transporter.sendMail({
        from: request.from.name
          ? `"${request.from.name}" <${request.from.email}>`
          : request.from.email,
        to: request.to,
        replyTo: request.replyTo,
        subject: request.subject,
        html: request.html,
        text: request.text,
        headers: {
          ...request.headers,
          "List-Unsubscribe": `<${request.unsubscribeUrl}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
          "X-Campaign-Recipient-Id": request.campaignRecipientId,
          "X-Campaign-Send-Id": request.campaignSendId,
        },
      });

      return {
        ok: true,
        providerMessageId: info.messageId ?? request.idempotencyKey,
        accepted: true,
      };
    } catch (error) {
      const err = error as { responseCode?: number; code?: string; message?: string };
      const status = err.responseCode;
      const msg = (err.message ?? "Gmail SMTP error").toLowerCase();
      const throttled =
        status === 421 ||
        status === 450 ||
        err.code === "EENVELOPE" ||
        msg.includes("rate") ||
        msg.includes("quota") ||
        msg.includes("too many");
      const permanent =
        status === 550 ||
        status === 551 ||
        status === 552 ||
        status === 553 ||
        status === 554 ||
        msg.includes("invalid login") ||
        msg.includes("username and password not accepted");
      const retryable = throttled || (!permanent && typeof status === "number" && status >= 400);

      return {
        ok: false,
        retryable: permanent ? false : retryable || throttled,
        category: throttled ? "THROTTLED" : permanent ? "PERMANENT" : "TRANSIENT",
        statusCode: status,
        error: err.message ?? "Gmail SMTP error",
      };
    }
  }
}
