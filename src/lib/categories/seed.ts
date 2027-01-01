import type { PrismaClient } from "@prisma/client";

import {
  FOOD_CATEGORY_APPEARANCE,
  FOOD_CATEGORY_NAME,
  FOOD_GROUP_DEFINITIONS,
} from "@/lib/categories/constants";

const BASE_CATEGORIES = [
  { name: FOOD_CATEGORY_NAME, ...FOOD_CATEGORY_APPEARANCE },
  { name: "Кафе и рестораны", color: "#D9774E", icon: "☕" },
  { name: "Транспорт", color: "#4F7CAC", icon: "🚌" },
  { name: "Дом и быт", color: "#B08B57", icon: "🏠" },
  { name: "Подписки", color: "#8A6BBE", icon: "📺" },
  { name: "Разное", color: "#7A837C", icon: "✨" },
];

/// Seeds the base categories and food groups for one owner. The operation is
/// idempotent and safe to call after a restore or for a brand-new SSO user.
export async function seedBaseCategories(
  prisma: PrismaClient,
  ownerId: string,
): Promise<void> {
  // Older installations used «Продукты» for groceries. Keep the expense history
  // but move it to the new «Еда» category before seeding.
  const legacy = await prisma.category.findUnique({
    where: { ownerId_name: { ownerId, name: "Продукты" } },
    select: { id: true },
  });
  const food = await prisma.category.findUnique({
    where: { ownerId_name: { ownerId, name: FOOD_CATEGORY_NAME } },
    select: { id: true },
  });

  if (legacy && !food) {
    await prisma.category.update({
      where: { id: legacy.id, ownerId },
      data: { name: FOOD_CATEGORY_NAME, ...FOOD_CATEGORY_APPEARANCE },
    });
  } else if (legacy && food) {
    await prisma.expense.updateMany({
      where: { ownerId, categoryId: legacy.id },
      data: { categoryId: food.id },
    });
    await prisma.category.delete({ where: { id: legacy.id, ownerId } });
  }

  for (const category of BASE_CATEGORIES) {
    await prisma.category.upsert({
      where: { ownerId_name: { ownerId, name: category.name } },
      update: { color: category.color, icon: category.icon, parentId: null },
      create: { ownerId, ...category },
    });
  }

  const foodCategory = await prisma.category.findUniqueOrThrow({
    where: { ownerId_name: { ownerId, name: FOOD_CATEGORY_NAME } },
    select: { id: true },
  });

  for (const group of FOOD_GROUP_DEFINITIONS) {
    await prisma.category.upsert({
      where: { ownerId_name: { ownerId, name: group.name } },
      update: {
        color: group.color,
        icon: group.icon,
        parentId: foodCategory.id,
      },
      create: {
        ownerId,
        ...group,
        parentId: foodCategory.id,
      },
    });
  }
}

export function baseCategoryCounts(): {
  categories: number;
  foodGroups: number;
} {
  return {
    categories: BASE_CATEGORIES.length,
    foodGroups: FOOD_GROUP_DEFINITIONS.length,
  };
}
