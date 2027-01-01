import { NextResponse } from "next/server";

import { errorResponse } from "@/lib/api/handler";
import { requireOwnerId } from "@/lib/request-owner";
import { getSavingsSummary } from "@/lib/services/savings";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const ownerId = await requireOwnerId();
    const data = await getSavingsSummary(ownerId);
    return NextResponse.json({ data });
  } catch (error) {
    return errorResponse(error);
  }
}
