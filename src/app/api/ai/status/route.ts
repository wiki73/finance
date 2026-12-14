import { NextResponse } from "next/server";

import { errorResponse } from "@/lib/api/handler";
import { getAiOverview } from "@/lib/services/ai";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await getAiOverview();
    return NextResponse.json({ data });
  } catch (error) {
    return errorResponse(error);
  }
}
