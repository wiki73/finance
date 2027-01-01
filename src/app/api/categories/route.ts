import { NextResponse } from "next/server";

import { errorResponse, readJsonBody } from "@/lib/api/handler";
import { requireOwnerId } from "@/lib/request-owner";
import { createCategory, listCategories } from "@/lib/services/categories";
import { createCategorySchema } from "@/lib/validations/category";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const ownerId = await requireOwnerId();
    const data = await listCategories(ownerId);
    return NextResponse.json({ data });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const ownerId = await requireOwnerId();
    const body = await readJsonBody(request);
    const input = createCategorySchema.parse(body);
    const data = await createCategory(ownerId, input);
    return NextResponse.json({ data }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
