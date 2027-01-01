import { PrismaClient } from "@prisma/client";

import {
  baseCategoryCounts,
  seedBaseCategories,
} from "../src/lib/categories/seed";
import { defaultOwnerId } from "../src/lib/owners";

const prisma = new PrismaClient();

async function main() {
  const ownerId = defaultOwnerId();
  await seedBaseCategories(prisma, ownerId);
  const counts = baseCategoryCounts();
  console.log(
    `Seeded ${counts.categories} base categories and ${counts.foodGroups} food groups for owner ${ownerId}.`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
