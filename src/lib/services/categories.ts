import { Prisma } from "@prisma/client";

import {
  DEFAULT_CATEGORY_NAME,
  FOOD_CATEGORY_NAME,
  FOOD_CATEGORY_APPEARANCE,
  FOOD_GROUP_DEFINITIONS,
} from "@/lib/categories/constants";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import type { CreateCategoryInput } from "@/lib/validations/category";
import type { CategoryDTO } from "@/types";

const categorySelect = {
  id: true,
  name: true,
  color: true,
  icon: true,
} satisfies Prisma.CategorySelect;

/// General (root) categories. Food product groups are intentionally excluded:
/// they are used for receipt analytics, not for assigning an expense.
export async function listCategories(): Promise<CategoryDTO[]> {
  return prisma.category.findMany({
    where: { parentId: null },
    orderBy: [{ createdAt: "asc" }, { name: "asc" }],
    select: categorySelect,
  });
}

export async function listFoodGroups(): Promise<CategoryDTO[]> {
  const food = await prisma.category.findUnique({
    where: { name: FOOD_CATEGORY_NAME },
    select: { id: true },
  });
  if (!food) return [];

  return prisma.category.findMany({
    where: { parentId: food.id },
    orderBy: [{ createdAt: "asc" }, { name: "asc" }],
    select: categorySelect,
  });
}

export async function createCategory(input: CreateCategoryInput): Promise<CategoryDTO> {
  try {
    return await prisma.category.create({
      data: {
        name: input.name,
        color: input.color,
        icon: input.icon,
      },
      select: categorySelect,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new ConflictError("Категория с таким названием уже существует");
    }
    throw error;
  }
}

export async function ensureCategoryExists(categoryId: string): Promise<void> {
  const category = await prisma.category.findUnique({
    where: { id: categoryId },
    select: { id: true, parentId: true },
  });

  if (!category) {
    throw new NotFoundError("Категория не найдена");
  }

  if (category.parentId) {
    throw new NotFoundError("Выберите общую категорию, а не раздел еды");
  }
}

/// Returns the fallback category id, creating «Разное» if an older database
/// somehow lost it. Used when the caller does not pass a category.
export async function getDefaultCategoryId(): Promise<string> {
  const existing = await prisma.category.findUnique({
    where: { name: DEFAULT_CATEGORY_NAME },
    select: { id: true },
  });
  if (existing) return existing.id;

  const created = await prisma.category.upsert({
    where: { name: DEFAULT_CATEGORY_NAME },
    update: {},
    create: { name: DEFAULT_CATEGORY_NAME },
    select: { id: true },
  });
  return created.id;
}

/// Ensures the root «Еда» category and its product groups exist. Seed normally
/// creates them, but the worker calls this defensively before classifying.
export async function ensureFoodTaxonomy(): Promise<{
  foodCategoryId: string;
  foodGroups: CategoryDTO[];
}> {
  const food = await prisma.category.upsert({
    where: { name: FOOD_CATEGORY_NAME },
    update: { parentId: null },
    create: { name: FOOD_CATEGORY_NAME, ...FOOD_CATEGORY_APPEARANCE },
    select: { id: true },
  });

  for (const group of FOOD_GROUP_DEFINITIONS) {
    await prisma.category.upsert({
      where: { name: group.name },
      update: { parentId: food.id, color: group.color, icon: group.icon },
      create: { ...group, parentId: food.id },
    });
  }

  const foodGroups = await prisma.category.findMany({
    where: { parentId: food.id },
    orderBy: [{ createdAt: "asc" }, { name: "asc" }],
    select: categorySelect,
  });

  return { foodCategoryId: food.id, foodGroups };
}
