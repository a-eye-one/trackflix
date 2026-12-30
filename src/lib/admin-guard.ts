import { auth } from "@/auth";
import { isCatalogAdmin } from "@/lib/admin-auth";

export interface AdminCheck {
  ok: boolean;
  /** Signed-in user id when authorized via session; null for token auth. */
  userId: string | null;
}

/**
 * Authorize a catalog-admin request: Bearer CATALOG_ADMIN_TOKEN (for the
 * refresh job, no session needed) or a signed-in ADMIN_EMAILS user.
 */
export async function checkCatalogAdmin(req: Request): Promise<AdminCheck> {
  const authorization = req.headers.get("authorization");
  // Token path first so the job never needs a session cookie.
  if (
    isCatalogAdmin({
      authorization,
      catalogToken: process.env.CATALOG_ADMIN_TOKEN,
    })
  ) {
    return { ok: true, userId: null };
  }
  const session = await auth();
  const userId = session?.user?.id ?? null;
  const ok =
    !!userId &&
    isCatalogAdmin({
      email: session?.user?.email,
      adminEmails: process.env.ADMIN_EMAILS,
    });
  return { ok, userId: ok ? userId : null };
}
