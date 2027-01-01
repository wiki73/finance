import { NextResponse } from "next/server";

import { errorResponse, readJsonBody } from "@/lib/api/handler";
import { requireOwnerId } from "@/lib/request-owner";
import { updateReceiptItemGroup } from "@/lib/services/receipts";
import { updateReceiptItemSchema } from "@/lib/validations/receipt";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string; itemId: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const ownerId = await requireOwnerId();
    const { id, itemId } = await context.params;
    const body = await readJsonBody(request);
    const input = updateReceiptItemSchema.parse(body);
    const data = await updateReceiptItemGroup(
      ownerId,
      id,
      itemId,
      input.foodGroupId,
    );
    return NextResponse.json({ data });
  } catch (error) {
    return errorResponse(error);
  }
}
