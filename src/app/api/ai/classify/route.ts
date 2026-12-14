import { NextResponse } from "next/server";
import { z } from "zod";

import { errorResponse, readJsonBody } from "@/lib/api/handler";
import { NotFoundError } from "@/lib/errors";
import { getAiConfig } from "@/lib/ai/config";
import {
  enqueueAllExpensesForClassification,
  enqueueExpenseClassification,
  runClassificationQueueInBackground,
} from "@/lib/ai/worker";

export const dynamic = "force-dynamic";

const bodySchema = z
  .object({
    scope: z.enum(["all", "expense"]).default("all"),
    expenseId: z.string().trim().min(1).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.scope === "expense" && !value.expenseId) {
      ctx.addIssue({
        code: "custom",
        message: "Укажите expenseId",
        path: ["expenseId"],
      });
    }
  });

export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    const input = bodySchema.parse(body);

    if (input.scope === "expense" && input.expenseId) {
      const queued = await enqueueExpenseClassification(input.expenseId);
      if (!queued) {
        throw new NotFoundError(
          "Расход не найден или уже классифицируется прямо сейчас",
        );
      }
      if (!getAiConfig().workerEnabled) runClassificationQueueInBackground();
      return NextResponse.json({ data: { queued: 1 } }, { status: 202 });
    }

    const queued = await enqueueAllExpensesForClassification();
    if (!getAiConfig().workerEnabled) runClassificationQueueInBackground();
    return NextResponse.json({ data: { queued } }, { status: 202 });
  } catch (error) {
    return errorResponse(error);
  }
}
