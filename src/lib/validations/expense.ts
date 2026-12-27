import { z } from "zod";

import { MAX_EXPENSE_AMOUNT } from "@/lib/config";
import { parseDateOnly } from "@/lib/dates";

const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Дата должна быть в формате ГГГГ-ММ-ДД" })
  .refine((value) => parseDateOnly(value) !== null, {
    error: "Укажите существующую дату",
  });

const amountSchema = z
  .number({ error: "Укажите сумму" })
  .int({ error: "Сумма должна быть указана в копейках целым числом" })
  .positive({ error: "Сумма должна быть больше нуля" })
  .max(MAX_EXPENSE_AMOUNT, { error: "Сумма слишком большая" });

const currencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, { error: "Валюта должна быть трёхбуквенным кодом" });

const optionalTextSchema = (max: number, message: string) =>
  z.preprocess(
    (value) => {
      if (typeof value !== "string") return value;
      const trimmed = value.trim();
      return trimmed.length === 0 ? null : trimmed;
    },
    z.union([z.string().max(max, { error: message }), z.null()]).optional(),
  );

const spentAtSchema = z.iso
  .datetime({ offset: true, error: "Укажите корректные дату и время" })
  .transform((value) => new Date(value));

const categoryIdSchema = z
  .string({ error: "Выберите категорию" })
  .trim()
  .min(1, { error: "Выберите категорию" });

const typeSchema = z.enum(["EXPENSE", "INCOME"], {
  error: "Тип операции должен быть EXPENSE или INCOME",
});

export const createExpenseSchema = z.object({
  amount: amountSchema,
  currency: currencySchema.default("RUB"),
  merchant: optionalTextSchema(120, "Название не должно быть длиннее 120 символов"),
  note: optionalTextSchema(500, "Заметка слишком длинная"),
  spentAt: spentAtSchema,
  type: typeSchema.default("EXPENSE"),
  /// Omit to let rules/background classifier pick a category.
  categoryId: categoryIdSchema.optional(),
});

export const updateExpenseSchema = z
  .object({
    amount: amountSchema.optional(),
    currency: currencySchema.optional(),
    merchant: optionalTextSchema(120, "Название не должно быть длиннее 120 символов"),
    note: optionalTextSchema(500, "Заметка слишком длинная"),
    spentAt: spentAtSchema.optional(),
    type: typeSchema.optional(),
    categoryId: categoryIdSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    error: "Передайте хотя бы одно поле для обновления",
  });

export const expenseQuerySchema = z
  .object({
    categoryId: z.string().trim().min(1).optional(),
    type: typeSchema.optional(),
    q: z
      .string()
      .trim()
      .max(120, { error: "Поисковая строка слишком длинная" })
      .optional(),
    from: dateOnlySchema.optional(),
    to: dateOnlySchema.optional(),
    range: z.enum(["all"]).optional(),
    limit: z.coerce.number().int().min(1).max(500).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.range === "all" && (value.from || value.to)) {
      ctx.addIssue({
        code: "custom",
        message: "Нельзя одновременно выбрать всё время и диапазон дат",
        path: ["range"],
      });
    }

    if ((value.from && !value.to) || (!value.from && value.to)) {
      ctx.addIssue({
        code: "custom",
        message: "Укажите обе даты диапазона",
        path: [value.from ? "to" : "from"],
      });
    }

    if (value.from && value.to && value.from > value.to) {
      ctx.addIssue({
        code: "custom",
        message: "Начало периода не может быть позже конца",
        path: ["from"],
      });
    }
  });

export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;
export type UpdateExpenseInput = z.infer<typeof updateExpenseSchema>;
export type ExpenseQuery = z.infer<typeof expenseQuerySchema>;

export function queryRecordFromSearchParams(
  params: URLSearchParams | Record<string, string | string[] | undefined>,
): Record<string, string> {
  const entries =
    params instanceof URLSearchParams
      ? Array.from(params.entries())
      : Object.entries(params).flatMap(([key, value]) => {
          if (Array.isArray(value)) return value.map((item) => [key, item] as const);
          return value === undefined ? [] : [[key, value] as const];
        });

  const record: Record<string, string> = {};
  for (const [key, value] of entries) {
    if (value.trim() !== "") record[key] = value;
  }
  return record;
}
