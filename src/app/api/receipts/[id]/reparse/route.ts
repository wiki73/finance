import { NextResponse } from "next/server";

import { errorResponse } from "@/lib/api/handler";
import { reparseReceipt } from "@/lib/receipts/ingest";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const data = await reparseReceipt(id);
    return NextResponse.json({ data });
  } catch (error) {
    return errorResponse(error);
  }
}
