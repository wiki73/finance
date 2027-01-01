import { headers } from "next/headers";

import { AppError } from "@/lib/errors";
import { defaultOwnerId, ownerIdFromHeaders } from "@/lib/owners";
import { ensureOwnerSetup } from "@/lib/services/owner-setup";

/// Resolves the SSO user id for the current request. Caddy verifies the
/// session and sets `X-Auth-User`; in production a missing header is rejected
/// instead of falling back to a shared owner. Development without SSO uses
/// FINANCE_DEFAULT_OWNER_ID (or "local").
export async function requireOwnerId(): Promise<string> {
  const requestHeaders = await headers();
  const fromHeader = ownerIdFromHeaders((name) => requestHeaders.get(name));
  const ownerId =
    fromHeader ??
    (process.env.NODE_ENV !== "production" ? defaultOwnerId() : null);

  if (!ownerId) {
    throw new AppError(
      401,
      "UNAUTHORIZED",
      "Требуется вход через единый вход",
    );
  }

  await ensureOwnerSetup(ownerId);
  return ownerId;
}
