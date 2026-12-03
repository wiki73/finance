import { Prisma } from "@prisma/client";

import { ConflictError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import type { CreateCategoryInput } from "@/lib/validations/category";
import type { CategoryDTO } from "@/types";

export async function listCategories(): Promise<CategoryDTO[]> {
  const categories = await prisma.category.findMany({
    orderBy: [{ createdAt: "asc" }, { name: "asc" }],
    select: { id: true, name: true, color: true, icon: true },
  });

  return categories;
}

export async function createCategory(input: CreateCategoryInput): Promise<CategoryDTO> {
  try {
    return await prisma.category.create({
      data: {
        name: input.name,
        color: input.color,
        icon: input.icon,
      },
      select: { id: true, name: true, color: true, icon: true },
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
    select: { id: true },
  });

  if (!category) {
    throw new NotFoundError("Категория не найдена");
  }
}
