import { KMSClient, EncryptCommand, DecryptCommand } from "@aws-sdk/client-kms";
import crypto from "node:crypto";

const KMS_KEY_ID = process.env["AWS_KMS_KEY_ID"];
// 64-hex-char (32-byte) key used only in dev mode — never in production
const DEV_KEY_HEX = process.env["TRACKER_DEV_KEY"] ?? "0".repeat(64);

function devKey(): Buffer {
  return Buffer.from(DEV_KEY_HEX, "hex");
}

// dev mode: AES-256-GCM with local key — NOT suitable for production
function devEncrypt(plaintext: string): string {
  const key = devKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("base64");
}

function devDecrypt(ciphertext: string): string {
  const key = devKey();
  const buf = Buffer.from(ciphertext, "base64");
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const data = buf.subarray(28);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return decipher.update(data).toString("utf8") + decipher.final("utf8");
}

let kmsClient: KMSClient | null = null;
function getClient(): KMSClient {
  if (!kmsClient) kmsClient = new KMSClient({});
  return kmsClient;
}

export async function encrypt(plaintext: string): Promise<string> {
  if (!KMS_KEY_ID || KMS_KEY_ID === "dev") {
    return devEncrypt(plaintext);
  }
  const result = await getClient().send(new EncryptCommand({
    KeyId: KMS_KEY_ID,
    Plaintext: Buffer.from(plaintext, "utf8"),
  }));
  return Buffer.from(result.CiphertextBlob!).toString("base64");
}

export async function decrypt(ciphertext: string): Promise<string> {
  if (!KMS_KEY_ID || KMS_KEY_ID === "dev") {
    return devDecrypt(ciphertext);
  }
  const result = await getClient().send(new DecryptCommand({
    CiphertextBlob: Buffer.from(ciphertext, "base64"),
  }));
  return Buffer.from(result.Plaintext!).toString("utf8");
}
