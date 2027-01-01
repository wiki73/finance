import { NextResponse } from "next/server";

import { errorResponse } from "@/lib/api/handler";
import { APP_TIMEZONE } from "@/lib/config";
import { resolveDateRangeFilter } from "@/lib/filters";
import { requireOwnerId } from "@/lib/request-owner";
import { listReceipts } from "@/lib/services/receipts";
import { queryRecordFromSearchParams } from "@/lib/validations/expense";
import { receiptQuerySchema } from "@/lib/validations/receipt";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const ownerId = await requireOwnerId();
    const params = new URL(request.url).searchParams;
    const query = receiptQuerySchema.parse(queryRecordFromSearchParams(params));
    const resolved = resolveDateRangeFilter(query, APP_TIMEZONE);
    const data = await listReceipts(
      ownerId,
      {
        ...resolved,
        status: query.status ?? "ALL",
        categoryId: query.categoryId,
      },
      query.limit ?? 200,
    );
    return NextResponse.json({ data });
  } catch (error) {
    return errorResponse(error);
  }
}
