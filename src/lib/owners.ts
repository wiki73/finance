const MAX_OWNER_ID_LENGTH = 128;

/// SSO user ids arrive in the `X-Auth-User` header set by Caddy. Keep only
/// values that are safe to store and compare; identity itself is verified by
/// the auth service before Caddy forwards the request.
export function sanitizeOwnerId(
  value: string | null | undefined,
): string | null {
  const raw = value?.trim();
  if (!raw || raw.length > MAX_OWNER_ID_LENGTH) return null;
  if (/[\u0000-\u001f\u007f]/.test(raw)) return null;
  return raw;
}

export function ownerIdFromHeaders(
  getHeader: (name: string) => string | null,
): string | null {
  return sanitizeOwnerId(getHeader("x-auth-user"));
}

/// Owner used by CLI seeds and local development without SSO.
export function defaultOwnerId(): string {
  return sanitizeOwnerId(process.env.FINANCE_DEFAULT_OWNER_ID) ?? "local";
}

/// Gmail receipt import is configured for one mailbox, so imported receipts
/// belong to the owner that owns that mailbox.
export function syncOwnerId(): string {
  return (
    sanitizeOwnerId(process.env.FINANCE_SYNC_OWNER_ID) ?? defaultOwnerId()
  );
}
