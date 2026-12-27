import { z } from "zod";

export const createCategorySchema = z.object({
  name: z
    .string({ error: "Укажите название категории" })
    .trim()
    .min(1, { error: "Укажите название категории" })
    .max(40, { error: "Название не должно быть длиннее 40 символов" }),
  color: z
    .string()
    .trim()
    .regex(/^#[0-9A-Fa-f]{6}$/, { error: "Цвет должен быть в формате #RRGGBB" })
    .default("#6B7280"),
  icon: z
    .string()
    .trim()
    .min(1, { error: "Добавьте иконку" })
    .max(16, { error: "Иконка слишком длинная" })
    .default("🏷️"),
});

export const updateCategorySchema = z
  .object({
    name: z
      .string({ error: "Укажите название категории" })
      .trim()
      .min(1, { error: "Укажите название категории" })
      .max(40, { error: "Название не должно быть длиннее 40 символов" })
      .optional(),
    color: z
      .string()
      .trim()
      .regex(/^#[0-9A-Fa-f]{6}$/, { error: "Цвет должен быть в формате #RRGGBB" })
      .optional(),
    icon: z
      .string()
      .trim()
      .min(1, { error: "Добавьте иконку" })
      .max(16, { error: "Иконка слишком длинная" })
      .optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    error: "Передайте хотя бы одно поле для изменения",
  });

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
