import { createHash, randomBytes } from "node:crypto";

/** 256-bit URL-safe random token. Goes in the link; never stored. */
export function generateToken() {
  return randomBytes(32).toString("base64url");
}

/** What we store and look up by. A DB leak doesn't expose usable invite links. */
export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
