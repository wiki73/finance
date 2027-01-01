import { timingSafeEqual } from "node:crypto";

import { NextResponse } from "next/server";

import { errorResponse } from "@/lib/api/handler";
import { syncOwnerId } from "@/lib/owners";
import { syncReceipts } from "@/lib/receipts/sync";
import { ensureOwnerSetup } from "@/lib/services/owner-setup";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function isAuthorized(request: Request, secret: string): boolean {
  const header = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;

  const providedBuffer = Buffer.from(header);
  const expectedBuffer = Buffer.from(expected);

  if (providedBuffer.length !== expectedBuffer.length) return false;
  return timingSafeEqual(providedBuffer, expectedBuffer);
}

export async function POST(request: Request) {
  try {
    const secret = process.env.CRON_SECRET?.trim();

    if (!secret) {
      return NextResponse.json(
        {
          error: {
            code: "CRON_SECRET_NOT_CONFIGURED",
            message: "Для API-синхронизации задайте CRON_SECRET в .env",
          },
        },
        { status: 503 },
      );
    }

    if (!isAuthorized(request, secret)) {
      return NextResponse.json(
        {
          error: {
            code: "UNAUTHORIZED",
            message: "Неверный или отсутствующий Authorization: Bearer <CRON_SECRET>",
          },
        },
        { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
      );
    }

    const ownerId = syncOwnerId();
    await ensureOwnerSetup(ownerId);
    const stats = await syncReceipts(ownerId);
    return NextResponse.json({ data: stats });
  } catch (error) {
    return errorResponse(error);
  }
}
