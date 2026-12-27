import { NextResponse } from "next/server";

import { errorResponse, readJsonBody } from "@/lib/api/handler";
import {
  createSavingsAccount,
  listSavingsAccounts,
} from "@/lib/services/savings";
import { createSavingsAccountSchema } from "@/lib/validations/savings";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await listSavingsAccounts();
    return NextResponse.json({ data });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    const input = createSavingsAccountSchema.parse(body);
    const data = await createSavingsAccount(input);
    return NextResponse.json({ data }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
