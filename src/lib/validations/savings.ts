import { z } from "zod";

import { MAX_EXPENSE_AMOUNT } from "@/lib/config";

const moneySchema = z
  .number({ error: "Укажите сумму" })
  .int({ error: "Сумма должна быть указана в копейках целым числом" })
  .min(0, { error: "Сумма не может быть отрицательной" })
  .max(MAX_EXPENSE_AMOUNT, { error: "Сумма слишком большая" });

const rateSchema = z
  .number()
  .int({ error: "Ставка должна быть целым числом базисных пунктов" })
  .min(0, { error: "Ставка не может быть отрицательной" })
  .max(10000, { error: "Ставка не может превышать 100%" })
  .nullable();

const nameSchema = z
  .string({ error: "Укажите название счёта" })
  .trim()
  .min(1, { error: "Укажите название счёта" })
  .max(80, { error: "Название не должно быть длиннее 80 символов" });

export const createSavingsAccountSchema = z.object({
  name: nameSchema,
  amount: moneySchema.default(0),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, { error: "Валюта должна быть трёхбуквенным кодом" })
    .default("RUB"),
  annualRateBps: rateSchema.optional().default(null),
});

export const updateSavingsAccountSchema = z
  .object({
    name: nameSchema.optional(),
    amount: moneySchema.optional(),
    currency: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{3}$/, { error: "Валюта должна быть трёхбуквенным кодом" })
      .optional(),
    annualRateBps: rateSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    error: "Передайте хотя бы одно поле для изменения",
  });

export type CreateSavingsAccountInput = z.infer<typeof createSavingsAccountSchema>;
export type UpdateSavingsAccountInput = z.infer<typeof updateSavingsAccountSchema>;
