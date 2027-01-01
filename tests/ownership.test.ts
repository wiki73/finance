import assert from "node:assert/strict";
import test from "node:test";

import {
  defaultOwnerId,
  ownerIdFromHeaders,
  sanitizeOwnerId,
  syncOwnerId,
} from "../src/lib/owners";

test("owner id comes from the SSO X-Auth-User header", () => {
  const headers = new Map([["x-auth-user", "user-1"]]);
  assert.equal(
    ownerIdFromHeaders((name) => headers.get(name) ?? null),
    "user-1",
  );
  assert.equal(
    ownerIdFromHeaders((name) => (name === "x-auth-user" ? "   " : null)),
    null,
  );
});

test("owner id rejects control characters and oversized values", () => {
  assert.equal(sanitizeOwnerId("user\n2"), null);
  assert.equal(sanitizeOwnerId("x".repeat(129)), null);
  assert.equal(sanitizeOwnerId(null), null);
  assert.equal(sanitizeOwnerId("user-2"), "user-2");
});

test("sync owner defaults to the default owner", () => {
  const previousSync = process.env.FINANCE_SYNC_OWNER_ID;
  const previousDefault = process.env.FINANCE_DEFAULT_OWNER_ID;

  try {
    delete process.env.FINANCE_SYNC_OWNER_ID;
    process.env.FINANCE_DEFAULT_OWNER_ID = "owner-default";
    assert.equal(defaultOwnerId(), "owner-default");
    assert.equal(syncOwnerId(), "owner-default");

    process.env.FINANCE_SYNC_OWNER_ID = "owner-mail";
    assert.equal(syncOwnerId(), "owner-mail");
  } finally {
    if (previousSync === undefined) delete process.env.FINANCE_SYNC_OWNER_ID;
    else process.env.FINANCE_SYNC_OWNER_ID = previousSync;
    if (previousDefault === undefined) delete process.env.FINANCE_DEFAULT_OWNER_ID;
    else process.env.FINANCE_DEFAULT_OWNER_ID = previousDefault;
  }
});
