import { NextResponse } from "next/server";

import { errorResponse, readJsonBody } from "@/lib/api/handler";
import { APP_TIMEZONE } from "@/lib/config";
import { resolveExpenseFilter } from "@/lib/filters";
import { requireOwnerId } from "@/lib/request-owner";
import { createExpense, listExpenses } from "@/lib/services/expenses";
import {
  createExpenseSchema,
  expenseQuerySchema,
  queryRecordFromSearchParams,
} from "@/lib/validations/expense";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const ownerId = await requireOwnerId();
    const params = new URL(request.url).searchParams;
    const query = expenseQuerySchema.parse(queryRecordFromSearchParams(params));
    const filter = resolveExpenseFilter(query, APP_TIMEZONE);
    const limit = query.limit ?? 200;
    const data = await listExpenses(ownerId, filter, limit);

    return NextResponse.json({
      data,
      meta: { period: filter.period, count: data.length, limit },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const ownerId = await requireOwnerId();
    const body = await readJsonBody(request);
    const input = createExpenseSchema.parse(body);
    const data = await createExpense(ownerId, input);
    return NextResponse.json({ data }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
