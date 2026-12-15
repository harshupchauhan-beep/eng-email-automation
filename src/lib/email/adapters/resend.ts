import { createHmac } from "node:crypto";
import { getEnv } from "../../env";
import { safeEqual } from "../../crypto";
import type { EmailProviderAdapter, SendRequest, SendResult } from "../types";

const RESEND_API = "https://api.resend.com/emails";

/**
 * Resend (https://resend.com) over its HTTP API.
 * Default Resend rate limit is 2 requests/second per team; keep
 * EMAIL_RATE_LIMIT_PER_SECOND at or below your account's limit.
 */
export class ResendAdapter implements EmailProviderAdapter {
  name = "resend";

  private apiKey() {
    const env = getEnv();
    return env.RESEND_API_KEY ?? env.EMAIL_PROVIDER_API_KEY;
  }

  async send(request: SendRequest): Promise<SendResult> {
    const key = this.apiKey();
    if (!key) {
      return {
        ok: false,
        retryable: false,
        category: "PROVIDER_REJECTED",
        error: "Resend API key is not configured",
      };
    }
    const from = request.from.name
      ? `${request.from.name} <${request.from.email}>`
      : request.from.email;
    const body = {
      from,
      to: [request.to],
      subject: request.subject,
      html: request.html,
      text: request.text,
      ...(request.replyTo ? { reply_to: request.replyTo } : {}),
      headers: {
        ...(request.headers ?? {}),
        "List-Unsubscribe": `<${request.unsubscribeUrl}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
      tags: [
        { name: "campaignRecipientId", value: safeTag(request.campaignRecipientId) },
        { name: "campaignSendId", value: safeTag(request.campaignSendId) },
      ],
    };

    let response: Response;
    try {
      response = await fetch(RESEND_API, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          "Idempotency-Key": request.idempotencyKey.slice(0, 256),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
      });
    } catch (error) {
      return {
        ok: false,
        retryable: true,
        category: "TRANSIENT",
        error: (error as Error).message ?? "Resend network error",
      };
    }

    let json: { id?: string; message?: string; name?: string } = {};
    try {
      json = (await response.json()) as typeof json;
    } catch {
      /* empty body */
    }

    if (response.ok && json.id) {
      return { ok: true, providerMessageId: json.id, accepted: true };
    }

    const status = response.status;
    const throttled = status === 429;
    const retryable = throttled || status >= 500;
    return {
      ok: false,
      retryable,
      category: throttled ? "THROTTLED" : retryable ? "TRANSIENT" : "PROVIDER_REJECTED",
      statusCode: status,
      error: `${json.name ?? "resend_error"}: ${json.message ?? response.statusText}`,
    };
  }

  async verifyWebhook(rawBody: string, headers: Record<string, string>): Promise<boolean> {
    return verifyResendSignature(rawBody, headers, getEnv().RESEND_WEBHOOK_SECRET);
  }
}

function safeTag(value: string) {
  return value.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 256);
}

/** Resend signs webhooks with Svix: HMAC-SHA256 over `${id}.${timestamp}.${body}`. */
export function verifyResendSignature(
  rawBody: string,
  headers: Record<string, string>,
  secret: string | undefined,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  if (!secret) return false;
  const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  const id = lower["svix-id"];
  const timestamp = lower["svix-timestamp"];
  const signatureHeader = lower["svix-signature"];
  if (!id || !timestamp || !signatureHeader) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowSeconds - ts) > 300) return false;
  const keyBytes = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", keyBytes)
    .update(`${id}.${timestamp}.${rawBody}`)
    .digest("base64");
  return signatureHeader
    .split(" ")
    .map((part) => part.split(",")[1] ?? "")
    .some((sig) => sig.length > 0 && safeEqual(sig, expected));
}
