import { z } from "zod";

import { parseDateOnly } from "@/lib/dates";

const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Дата должна быть в формате ГГГГ-ММ-ДД" })
  .refine((value) => parseDateOnly(value) !== null, {
    error: "Укажите существующую дату",
  });

export const attachReceiptSchema = z.object({
  expenseId: z
    .string({ error: "Выберите операцию" })
    .trim()
    .min(1, { error: "Выберите операцию" }),
});

export const transferReceiptSchema = z.object({
  categoryId: z.string().trim().min(1).optional(),
});

export const updateReceiptItemSchema = z.object({
  foodGroupId: z.union([z.string().trim().min(1), z.null()]),
});

export const receiptQuerySchema = z
  .object({
    status: z.enum(["PARSED", "PENDING", "FAILED", "PROBLEM", "ALL"]).optional(),
    categoryId: z.string().trim().min(1).optional(),
    from: dateOnlySchema.optional(),
    to: dateOnlySchema.optional(),
    range: z.enum(["all"]).optional(),
    limit: z.coerce.number().int().min(1).max(200).optional(),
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

export type AttachReceiptInput = z.infer<typeof attachReceiptSchema>;
export type TransferReceiptInput = z.infer<typeof transferReceiptSchema>;
export type UpdateReceiptItemInput = z.infer<typeof updateReceiptItemSchema>;
export type ReceiptQuery = z.infer<typeof receiptQuerySchema>;
