import { NextResponse } from "next/server";

import { errorResponse, readJsonBody } from "@/lib/api/handler";
import { requireOwnerId } from "@/lib/request-owner";
import {
  createSavingsAccount,
  listSavingsAccounts,
} from "@/lib/services/savings";
import { createSavingsAccountSchema } from "@/lib/validations/savings";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const ownerId = await requireOwnerId();
    const data = await listSavingsAccounts(ownerId);
    return NextResponse.json({ data });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const ownerId = await requireOwnerId();
    const body = await readJsonBody(request);
    const input = createSavingsAccountSchema.parse(body);
    const data = await createSavingsAccount(ownerId, input);
    return NextResponse.json({ data }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
