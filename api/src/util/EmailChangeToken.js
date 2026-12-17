import crypto from "crypto";

export const EMAIL_CHANGE_TTL_MS = 60 * 60 * 1000; // 1 hour

export function createEmailChangeToken() {
  return crypto.randomBytes(32).toString("hex");
}

export function hashEmailChangeToken(token) {
  return crypto.createHash("sha256").update(String(token ?? ""), "utf8").digest("hex");
}
