"use server";

import { revalidatePath } from "next/cache";

import { AppError } from "@/lib/errors";
import { syncOwnerId } from "@/lib/owners";
import { syncReceipts } from "@/lib/receipts/sync";
import { requireOwnerId } from "@/lib/request-owner";
import type { ReceiptSyncResult } from "@/types";

export async function syncReceiptsAction(): Promise<ReceiptSyncResult> {
  try {
    const ownerId = await requireOwnerId();
    if (ownerId !== syncOwnerId()) {
      return {
        ok: false,
        message: "Синхронизация Gmail доступна только владельцу почты",
      };
    }
    const stats = await syncReceipts(ownerId);
    revalidatePath("/");
    revalidatePath("/receipts");
    return { ok: true, stats };
  } catch (error) {
    if (error instanceof AppError) {
      return { ok: false, message: error.message };
    }

    console.error("Receipt sync action failed", error);
    return {
      ok: false,
      message: "Не удалось синхронизировать чеки. Попробуйте ещё раз",
    };
  }
}
