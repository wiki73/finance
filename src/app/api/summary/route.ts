import { NextResponse } from "next/server";

import { errorResponse } from "@/lib/api/handler";
import { APP_TIMEZONE } from "@/lib/config";
import { resolveExpenseFilter } from "@/lib/filters";
import { requireOwnerId } from "@/lib/request-owner";
import { getSummary } from "@/lib/services/summary";
import {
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
    const data = await getSummary(ownerId, filter);
    return NextResponse.json({ data });
  } catch (error) {
    return errorResponse(error);
  }
}
