import { NextResponse } from "next/server";

import { errorResponse } from "@/lib/api/handler";
import { getSavingsSummary } from "@/lib/services/savings";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await getSavingsSummary();
    return NextResponse.json({ data });
  } catch (error) {
    return errorResponse(error);
  }
}
