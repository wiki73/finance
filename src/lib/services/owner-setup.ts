import { Prisma } from "@prisma/client";

import { seedBaseCategories } from "@/lib/categories/seed";
import { prisma } from "@/lib/prisma";

const globalForOwnerSetup = globalThis as unknown as {
  ownerSetup?: Map<string, Promise<void>>;
};

function ownerSetupMap(): Map<string, Promise<void>> {
  if (!globalForOwnerSetup.ownerSetup) {
    globalForOwnerSetup.ownerSetup = new Map();
  }
  return globalForOwnerSetup.ownerSetup;
}

/// New SSO users start with the same set of base categories as the owner.
/// The in-memory promise deduplicates concurrent first requests; the DB check
/// keeps the operation idempotent after a restart.
export function ensureOwnerSetup(ownerId: string): Promise<void> {
  const map = ownerSetupMap();
  const pending = map.get(ownerId);
  if (pending) return pending;

  const run = (async () => {
    const existing = await prisma.category.count({ where: { ownerId } });
    if (existing > 0) return;
    try {
      await seedBaseCategories(prisma, ownerId);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        return;
      }
      throw error;
    }
  })().catch((error) => {
    map.delete(ownerId);
    throw error;
  });

  map.set(ownerId, run);
  return run;
}
