import { NextResponse } from "next/server";

import { errorResponse, readJsonBody } from "@/lib/api/handler";
import { transferReceiptToFinance } from "@/lib/services/receipts";
import { transferReceiptSchema } from "@/lib/validations/receipt";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const body = await readJsonBody(request);
    const input = transferReceiptSchema.parse(body);
    const data = await transferReceiptToFinance(id, input);
    return NextResponse.json({ data }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
