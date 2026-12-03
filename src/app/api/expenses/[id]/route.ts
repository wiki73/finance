import { NextResponse } from "next/server";

import { errorResponse, readJsonBody } from "@/lib/api/handler";
import {
  deleteExpense,
  getExpenseById,
  updateExpense,
} from "@/lib/services/expenses";
import { updateExpenseSchema } from "@/lib/validations/expense";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const data = await getExpenseById(id);
    return NextResponse.json({ data });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const body = await readJsonBody(request);
    const input = updateExpenseSchema.parse(body);
    const data = await updateExpense(id, input);
    return NextResponse.json({ data });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    await deleteExpense(id);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
