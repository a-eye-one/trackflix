import { createHash, timingSafeEqual } from "node:crypto";

/** Minimum length for CATALOG_ADMIN_TOKEN; shorter values fail closed. */
export const MIN_CATALOG_TOKEN_LENGTH = 32;

export interface CatalogAdminInput {
  /** Raw Authorization header, e.g. "Bearer <token>". */
  authorization?: string | null;
  /** Signed-in user's email, if any. */
  email?: string | null;
  /** ADMIN_EMAILS env value (comma-separated). */
  adminEmails?: string | null;
  /** CATALOG_ADMIN_TOKEN env value. */
  catalogToken?: string | null;
}

function sha256(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/**
 * Pure catalog-admin check: true iff the request carries a valid
 * `Authorization: Bearer <CATALOG_ADMIN_TOKEN>` (constant-time compare,
 * token must be at least MIN_CATALOG_TOKEN_LENGTH chars, fails closed when
 * the env var is unset/short) OR the signed-in email is in ADMIN_EMAILS.
 */
export function isCatalogAdmin(input: CatalogAdminInput): boolean {
  const expected = input.catalogToken ?? "";
  const header = input.authorization ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (match && expected.length >= MIN_CATALOG_TOKEN_LENGTH) {
    const provided = match[1].trim();
    if (timingSafeEqual(sha256(provided), sha256(expected))) return true;
  }

  const email = input.email?.trim().toLowerCase();
  if (email) {
    const admins = (input.adminEmails ?? "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    if (admins.includes(email)) return true;
  }

  return false;
}
