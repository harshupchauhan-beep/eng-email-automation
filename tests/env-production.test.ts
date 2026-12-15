import "./setup";
import { afterEach, describe, expect, it } from "vitest";
import { getEnv, resetEnvCache } from "../src/lib/env";

const productionBase = {
  NODE_ENV: "production",
  APP_URL: "https://mail.iccppglobal.com",
  EMAIL_PROVIDER: "ses",
  EMAIL_FROM_ADDRESS: "noreply@iccppglobal.com",
  ADMIN_PASSWORD: "a-real-password-value",
  SESSION_SECRET: "a".repeat(32),
  UNSUBSCRIBE_SECRET: "b".repeat(32),
  WEBHOOK_SECRET: "c".repeat(16),
  STORAGE_DRIVER: "s3",
  S3_BUCKET: "iccpp-email-imports",
};

describe("production environment", () => {
  const previous = new Map<string, string | undefined>();

  afterEach(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    previous.clear();
    resetEnvCache();
  });

  function apply(values: Record<string, string>) {
    for (const [key, value] of Object.entries(values)) {
      if (!previous.has(key)) previous.set(key, process.env[key]);
      process.env[key] = value;
    }
    resetEnvCache();
  }

  it("accepts SES and S3", () => {
    apply(productionBase);
    expect(getEnv().STORAGE_DRIVER).toBe("s3");
    expect(getEnv().EMAIL_PROVIDER).toBe("ses");
  });

  it("rejects the fake provider", () => {
    apply({ ...productionBase, EMAIL_PROVIDER: "fake" });
    expect(() => getEnv()).toThrow(/fake provider/);
  });

  it("rejects local disk and missing S3 bucket", () => {
    apply({ ...productionBase, STORAGE_DRIVER: "local" });
    expect(() => getEnv()).toThrow(/STORAGE_DRIVER/);
    apply({ ...productionBase, STORAGE_DRIVER: "s3", S3_BUCKET: "" });
    expect(() => getEnv()).toThrow(/S3_BUCKET/);
  });
});
