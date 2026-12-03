import { z } from "zod";

export const attachReceiptSchema = z.object({
  expenseId: z
    .string({ error: "Выберите расход" })
    .trim()
    .min(1, { error: "Выберите расход" }),
});

export type AttachReceiptInput = z.infer<typeof attachReceiptSchema>;
