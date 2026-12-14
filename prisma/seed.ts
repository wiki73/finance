import { PrismaClient } from "@prisma/client";

import {
  FOOD_CATEGORY_APPEARANCE,
  FOOD_CATEGORY_NAME,
  FOOD_GROUP_DEFINITIONS,
} from "../src/lib/categories/constants";

const prisma = new PrismaClient();

const categories = [
  { name: FOOD_CATEGORY_NAME, ...FOOD_CATEGORY_APPEARANCE },
  { name: "Кафе и рестораны", color: "#D9774E", icon: "☕" },
  { name: "Транспорт", color: "#4F7CAC", icon: "🚌" },
  { name: "Дом и быт", color: "#B08B57", icon: "🏠" },
  { name: "Подписки", color: "#8A6BBE", icon: "📺" },
  { name: "Разное", color: "#7A837C", icon: "✨" },
];

async function main() {
  // Older installations used «Продукты» for groceries. Keep the expense history
  // but move it to the new «Еда» category before seeding.
  const legacy = await prisma.category.findUnique({
    where: { name: "Продукты" },
    select: { id: true },
  });
  const food = await prisma.category.findUnique({
    where: { name: FOOD_CATEGORY_NAME },
    select: { id: true },
  });

  if (legacy && !food) {
    await prisma.category.update({
      where: { id: legacy.id },
      data: { name: FOOD_CATEGORY_NAME, ...FOOD_CATEGORY_APPEARANCE },
    });
  } else if (legacy && food) {
    await prisma.expense.updateMany({
      where: { categoryId: legacy.id },
      data: { categoryId: food.id },
    });
    await prisma.category.delete({ where: { id: legacy.id } });
  }

  for (const category of categories) {
    await prisma.category.upsert({
      where: { name: category.name },
      update: { color: category.color, icon: category.icon, parentId: null },
      create: category,
    });
  }

  const foodCategory = await prisma.category.findUniqueOrThrow({
    where: { name: FOOD_CATEGORY_NAME },
    select: { id: true },
  });

  for (const group of FOOD_GROUP_DEFINITIONS) {
    await prisma.category.upsert({
      where: { name: group.name },
      update: {
        color: group.color,
        icon: group.icon,
        parentId: foodCategory.id,
      },
      create: {
        ...group,
        parentId: foodCategory.id,
      },
    });
  }

  console.log(
    `Seeded ${categories.length} base categories and ${FOOD_GROUP_DEFINITIONS.length} food groups.`,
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
