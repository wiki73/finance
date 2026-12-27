"use server";

import { revalidatePath } from "next/cache";

import { AppError } from "@/lib/errors";
import { syncReceipts } from "@/lib/receipts/sync";
import type { ReceiptSyncResult } from "@/types";

export async function syncReceiptsAction(): Promise<ReceiptSyncResult> {
  try {
    const stats = await syncReceipts();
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
