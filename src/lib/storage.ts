import { createReadStream } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getEnv, type Env } from "./env";

export type StorageDriver = "local" | "s3" | "r2";

export function importObjectKey(jobId: string) {
  return `imports/${jobId}.csv`;
}

function localRoot() {
  const env = getEnv();
  return env.STORAGE_LOCAL_DIR ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "uploads");
}

function hasR2Config(env: Env) {
  return Boolean(env.R2_ACCOUNT_ID && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY && env.R2_BUCKET);
}

export function storageDriver(): StorageDriver {
  const env = getEnv();
  if (env.STORAGE_DRIVER) return env.STORAGE_DRIVER;
  return "local";
}

function bucketName(env: Env, driver: "s3" | "r2") {
  const bucket = driver === "s3" ? env.S3_BUCKET : env.R2_BUCKET;
  if (!bucket) throw new Error(`${driver === "s3" ? "S3_BUCKET" : "R2_BUCKET"} is required`);
  return bucket;
}

function objectClient(driver: "s3" | "r2") {
  const env = getEnv();
  if (driver === "r2") {
    if (!hasR2Config(env)) {
      throw new Error(
        "R2 storage requires R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET",
      );
    }
    return new S3Client({
      region: "auto",
      endpoint: env.R2_ENDPOINT ?? `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: env.R2_ACCESS_KEY_ID!,
        secretAccessKey: env.R2_SECRET_ACCESS_KEY!,
      },
    });
  }

  const credentials =
    env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
      ? { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY }
      : undefined;
  return new S3Client({
    region: env.S3_REGION ?? "us-east-1",
    endpoint: env.S3_ENDPOINT,
    credentials,
  });
}

export async function putImportCsv(jobId: string, bytes: Buffer) {
  const key = importObjectKey(jobId);
  const driver = storageDriver();
  if (driver === "local") {
    const filePath = path.join(localRoot(), key);
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, bytes);
    return key;
  }
  const env = getEnv();
  await objectClient(driver).send(
    new PutObjectCommand({
      Bucket: bucketName(env, driver),
      Key: key,
      Body: bytes,
      ContentType: "text/csv",
    }),
  );
  return key;
}

export async function openImportCsv(storedPath: string) {
  if (path.isAbsolute(storedPath) || storedPath.includes("\\") || storedPath.startsWith("uploads")) {
    return createReadStream(storedPath);
  }
  const driver = storageDriver();
  if (driver === "local") {
    return createReadStream(/*turbopackIgnore: true*/ path.join(localRoot(), storedPath));
  }
  const env = getEnv();
  const response = await objectClient(driver).send(
    new GetObjectCommand({
      Bucket: bucketName(env, driver),
      Key: storedPath,
    }),
  );
  const body = response.Body;
  if (!body) throw new Error(`Object ${storedPath} had no body`);
  if (body instanceof Readable) return body;
  const webStream = body.transformToWebStream();
  return Readable.fromWeb(webStream as unknown as import("node:stream/web").ReadableStream);
}
