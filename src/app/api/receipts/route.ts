import { NextResponse } from "next/server";
import { z } from "zod";

import { errorResponse } from "@/lib/api/handler";
import { listProblemReceipts } from "@/lib/services/receipts";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const query = querySchema.parse(Object.fromEntries(params));
    const data = await listProblemReceipts(query.limit ?? 20);
    return NextResponse.json({ data });
  } catch (error) {
    return errorResponse(error);
  }
}
