import { NextResponse } from "next/server";

import { errorResponse, readJsonBody } from "@/lib/api/handler";
import { requireOwnerId } from "@/lib/request-owner";
import {
  deleteSavingsAccount,
  getSavingsAccount,
  updateSavingsAccount,
} from "@/lib/services/savings";
import { updateSavingsAccountSchema } from "@/lib/validations/savings";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext) {
  try {
    const ownerId = await requireOwnerId();
    const { id } = await context.params;
    const data = await getSavingsAccount(ownerId, id);
    return NextResponse.json({ data });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const ownerId = await requireOwnerId();
    const { id } = await context.params;
    const body = await readJsonBody(request);
    const input = updateSavingsAccountSchema.parse(body);
    const data = await updateSavingsAccount(ownerId, id, input);
    return NextResponse.json({ data });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const ownerId = await requireOwnerId();
    const { id } = await context.params;
    await deleteSavingsAccount(ownerId, id);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
