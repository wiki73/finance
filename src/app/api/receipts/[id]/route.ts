import { NextResponse } from "next/server";

import { errorResponse, readJsonBody } from "@/lib/api/handler";
import {
  attachReceiptToExpense,
  getReceiptDetail,
} from "@/lib/services/receipts";
import { attachReceiptSchema } from "@/lib/validations/receipt";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const data = await getReceiptDetail(id);
    return NextResponse.json({ data });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const body = await readJsonBody(request);
    const input = attachReceiptSchema.parse(body);
    const data = await attachReceiptToExpense(id, input.expenseId);
    return NextResponse.json({ data });
  } catch (error) {
    return errorResponse(error);
  }
}
