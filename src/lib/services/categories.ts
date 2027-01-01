import { Prisma } from "@prisma/client";

import {
  DEFAULT_CATEGORY_NAME,
  FOOD_CATEGORY_NAME,
  FOOD_CATEGORY_APPEARANCE,
  FOOD_GROUP_DEFINITIONS,
  normalizeCategoryName,
} from "@/lib/categories/constants";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import type {
  CreateCategoryInput,
  UpdateCategoryInput,
} from "@/lib/validations/category";
import type { CategoryDTO } from "@/types";

const categorySelect = {
  id: true,
  name: true,
  color: true,
  icon: true,
  parentId: true,
} satisfies Prisma.CategorySelect;

const SYSTEM_CATEGORY_NAMES = new Set([
  normalizeCategoryName(FOOD_CATEGORY_NAME),
  normalizeCategoryName(DEFAULT_CATEGORY_NAME),
]);

function isSystemCategory(name: string): boolean {
  return SYSTEM_CATEGORY_NAMES.has(normalizeCategoryName(name));
}

function toCategoryDTO(
  category: Prisma.CategoryGetPayload<{ select: typeof categorySelect }>,
  extras: Partial<CategoryDTO> = {},
): CategoryDTO {
  return {
    id: category.id,
    name: category.name,
    color: category.color,
    icon: category.icon,
    parentId: category.parentId,
    isSystem: isSystemCategory(category.name),
    ...extras,
  };
}

/// General (root) categories. Food product groups are intentionally excluded:
/// they are used for receipt analytics, not for assigning a finance operation.
export async function listCategories(ownerId: string): Promise<CategoryDTO[]> {
  const categories = await prisma.category.findMany({
    where: { ownerId, parentId: null },
    orderBy: [{ createdAt: "asc" }, { name: "asc" }],
    select: {
      ...categorySelect,
      _count: { select: { expenses: true } },
    },
  });

  return categories.map((category) =>
    toCategoryDTO(category, {
      kind: "expense",
      usageCount: category._count.expenses,
    }),
  );
}

export async function listFoodGroups(ownerId: string): Promise<CategoryDTO[]> {
  const food = await prisma.category.findUnique({
    where: { ownerId_name: { ownerId, name: FOOD_CATEGORY_NAME } },
    select: { id: true },
  });
  if (!food) return [];

  const groups = await prisma.category.findMany({
    where: { ownerId, parentId: food.id },
    orderBy: [{ createdAt: "asc" }, { name: "asc" }],
    select: {
      ...categorySelect,
      _count: { select: { foodItems: true } },
    },
  });

  return groups.map((group) =>
    toCategoryDTO(group, {
      kind: "food",
      usageCount: group._count.foodItems,
    }),
  );
}

export async function getCategoryById(
  ownerId: string,
  id: string,
): Promise<CategoryDTO> {
  const category = await prisma.category.findFirst({
    where: { id, ownerId },
    select: categorySelect,
  });
  if (!category) throw new NotFoundError("Категория не найдена");
  return toCategoryDTO(category);
}

export async function createCategory(
  ownerId: string,
  input: CreateCategoryInput,
): Promise<CategoryDTO> {
  try {
    const category = await prisma.category.create({
      data: {
        ownerId,
        name: input.name,
        color: input.color,
        icon: input.icon,
      },
      select: categorySelect,
    });
    return toCategoryDTO(category, { kind: "expense", usageCount: 0 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new ConflictError("Категория с таким названием уже существует");
    }
    throw error;
  }
}

export async function updateCategory(
  ownerId: string,
  id: string,
  input: UpdateCategoryInput,
): Promise<CategoryDTO> {
  const existing = await prisma.category.findFirst({
    where: { id, ownerId },
    select: categorySelect,
  });
  if (!existing) throw new NotFoundError("Категория не найдена");

  if (
    input.name !== undefined &&
    isSystemCategory(existing.name) &&
    normalizeCategoryName(input.name) !== normalizeCategoryName(existing.name)
  ) {
    throw new ConflictError(
      "Системную категорию нельзя переименовать — можно изменить цвет и иконку",
    );
  }

  try {
    const updated = await prisma.category.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.color !== undefined ? { color: input.color } : {}),
        ...(input.icon !== undefined ? { icon: input.icon } : {}),
      },
      select: categorySelect,
    });
    return toCategoryDTO(updated, {
      kind: updated.parentId ? "food" : "expense",
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new ConflictError("Категория с таким названием уже существует");
    }
    throw error;
  }
}

export async function deleteCategory(
  ownerId: string,
  id: string,
): Promise<{ reassignedExpenses: number; affectedFoodItems: number }> {
  const existing = await prisma.category.findFirst({
    where: { id, ownerId },
    select: {
      id: true,
      name: true,
      parentId: true,
      _count: { select: { expenses: true, foodItems: true, children: true } },
    },
  });
  if (!existing) throw new NotFoundError("Категория не найдена");

  if (isSystemCategory(existing.name)) {
    throw new ConflictError("Системную категорию удалить нельзя");
  }

  if (existing.parentId) {
    // Receipt items reference product groups with ON DELETE SET NULL.
    await prisma.category.delete({ where: { id } });
    return {
      reassignedExpenses: 0,
      affectedFoodItems: existing._count.foodItems,
    };
  }

  const fallbackId = await getDefaultCategoryId(ownerId);
  if (fallbackId === id) {
    throw new ConflictError("Нельзя удалить резервную категорию «Разное»");
  }

  const [expensesUpdate] = await prisma.$transaction([
    prisma.expense.updateMany({
      where: { ownerId, categoryId: id },
      data: { categoryId: fallbackId, categorySource: "USER" },
    }),
    prisma.category.delete({ where: { id } }),
  ]);

  return {
    reassignedExpenses: expensesUpdate.count,
    affectedFoodItems: 0,
  };
}

export async function ensureCategoryExists(
  ownerId: string,
  categoryId: string,
): Promise<void> {
  const category = await prisma.category.findFirst({
    where: { id: categoryId, ownerId },
    select: { id: true, parentId: true },
  });

  if (!category) throw new NotFoundError("Категория не найдена");
  if (category.parentId) {
    throw new NotFoundError("Выберите общую категорию, а не раздел продуктов");
  }
}

/// Returns the fallback category id, creating «Разное» if an older database
/// somehow lost it. Used when the caller does not pass a category.
export async function getDefaultCategoryId(ownerId: string): Promise<string> {
  const existing = await prisma.category.findUnique({
    where: { ownerId_name: { ownerId, name: DEFAULT_CATEGORY_NAME } },
    select: { id: true },
  });
  if (existing) return existing.id;

  const created = await prisma.category.upsert({
    where: { ownerId_name: { ownerId, name: DEFAULT_CATEGORY_NAME } },
    update: {},
    create: {
      ownerId,
      name: DEFAULT_CATEGORY_NAME,
      color: "#7A837C",
      icon: "✨",
    },
    select: { id: true },
  });
  return created.id;
}

/// Ensures the root «Еда» category and its product groups exist. Seed normally
/// creates them, but the receipt classifier calls this defensively.
export async function ensureFoodTaxonomy(ownerId: string): Promise<{
  foodCategoryId: string;
  foodGroups: CategoryDTO[];
}> {
  const food = await prisma.category.upsert({
    where: { ownerId_name: { ownerId, name: FOOD_CATEGORY_NAME } },
    update: { parentId: null },
    create: {
      ownerId,
      name: FOOD_CATEGORY_NAME,
      ...FOOD_CATEGORY_APPEARANCE,
    },
    select: { id: true },
  });

  for (const group of FOOD_GROUP_DEFINITIONS) {
    await prisma.category.upsert({
      where: { ownerId_name: { ownerId, name: group.name } },
      update: { parentId: food.id, color: group.color, icon: group.icon },
      create: { ownerId, ...group, parentId: food.id },
    });
  }

  return {
    foodCategoryId: food.id,
    foodGroups: await listFoodGroups(ownerId),
  };
}
