import { notFound } from "next/navigation";

import { ReceiptDetailClient } from "@/components/receipt-detail-client";
import { APP_TIMEZONE } from "@/lib/config";
import { NotFoundError } from "@/lib/errors";
import { listCategories, listFoodGroups } from "@/lib/services/categories";
import { listAttachableExpenses } from "@/lib/services/expenses";
import { getReceiptDetail } from "@/lib/services/receipts";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Чек",
};

type ReceiptPageProps = {
  params: Promise<{ id: string }>;
};

export default async function ReceiptPage({ params }: ReceiptPageProps) {
  const { id } = await params;

  let receipt;
  try {
    receipt = await getReceiptDetail(id);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }

  const [foodGroups, financeCategories, attachableExpenses] = await Promise.all([
    listFoodGroups(),
    listCategories(),
    listAttachableExpenses(50),
  ]);

  return (
    <ReceiptDetailClient
      initialReceipt={receipt}
      foodGroups={foodGroups}
      financeCategories={financeCategories}
      attachableExpenses={attachableExpenses}
      timeZone={APP_TIMEZONE}
    />
  );
}
