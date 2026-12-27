import { NextResponse } from "next/server";

import { errorResponse, readJsonBody } from "@/lib/api/handler";
import { deleteCategory, updateCategory } from "@/lib/services/categories";
import { updateCategorySchema } from "@/lib/validations/category";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const body = await readJsonBody(request);
    const input = updateCategorySchema.parse(body);
    const data = await updateCategory(id, input);
    return NextResponse.json({ data });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const data = await deleteCategory(id);
    return NextResponse.json({ data });
  } catch (error) {
    return errorResponse(error);
  }
}
