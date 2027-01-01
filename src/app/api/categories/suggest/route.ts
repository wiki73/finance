import { NextResponse } from "next/server";
import { z } from "zod";

import { errorResponse, readJsonBody } from "@/lib/api/handler";
import { requireOwnerId } from "@/lib/request-owner";
import { suggestCategoryForText } from "@/lib/services/category-suggestions";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  merchant: z.string().max(120).nullable().optional(),
  note: z.string().max(500).nullable().optional(),
});

export async function POST(request: Request) {
  try {
    const ownerId = await requireOwnerId();
    const body = await readJsonBody(request);
    const input = bodySchema.parse(body);
    const data = await suggestCategoryForText(ownerId, input.merchant, input.note);
    return NextResponse.json({ data });
  } catch (error) {
    return errorResponse(error);
  }
}
