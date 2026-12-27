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
export async function listCategories(): Promise<CategoryDTO[]> {
  const categories = await prisma.category.findMany({
    where: { parentId: null },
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

export async function listFoodGroups(): Promise<CategoryDTO[]> {
  const food = await prisma.category.findUnique({
    where: { name: FOOD_CATEGORY_NAME },
    select: { id: true },
  });
  if (!food) return [];

  const groups = await prisma.category.findMany({
    where: { parentId: food.id },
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

export async function getCategoryById(id: string): Promise<CategoryDTO> {
  const category = await prisma.category.findUnique({
    where: { id },
    select: categorySelect,
  });
  if (!category) throw new NotFoundError("Категория не найдена");
  return toCategoryDTO(category);
}

export async function createCategory(input: CreateCategoryInput): Promise<CategoryDTO> {
  try {
    const category = await prisma.category.create({
      data: {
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
  id: string,
  input: UpdateCategoryInput,
): Promise<CategoryDTO> {
  const existing = await prisma.category.findUnique({
    where: { id },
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
  id: string,
): Promise<{ reassignedExpenses: number; affectedFoodItems: number }> {
  const existing = await prisma.category.findUnique({
    where: { id },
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

  const fallbackId = await getDefaultCategoryId();
  if (fallbackId === id) {
    throw new ConflictError("Нельзя удалить резервную категорию «Разное»");
  }

  const [expensesUpdate] = await prisma.$transaction([
    prisma.expense.updateMany({
      where: { categoryId: id },
      data: { categoryId: fallbackId, categorySource: "USER" },
    }),
    prisma.category.delete({ where: { id } }),
  ]);

  return {
    reassignedExpenses: expensesUpdate.count,
    affectedFoodItems: 0,
  };
}

export async function ensureCategoryExists(categoryId: string): Promise<void> {
  const category = await prisma.category.findUnique({
    where: { id: categoryId },
    select: { id: true, parentId: true },
  });

  if (!category) throw new NotFoundError("Категория не найдена");
  if (category.parentId) {
    throw new NotFoundError("Выберите общую категорию, а не раздел продуктов");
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
    create: { name: DEFAULT_CATEGORY_NAME, color: "#7A837C", icon: "✨" },
    select: { id: true },
  });
  return created.id;
}

/// Ensures the root «Еда» category and its product groups exist. Seed normally
/// creates them, but the receipt classifier calls this defensively.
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

  return { foodCategoryId: food.id, foodGroups: await listFoodGroups() };
}
