import { SavingsManager } from "@/components/savings-manager";
import { APP_TIMEZONE } from "@/lib/config";
import { requireOwnerId } from "@/lib/request-owner";
import { getSavingsSummary, listSavingsAccounts } from "@/lib/services/savings";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Сбережения",
};

export default async function SavingsPage() {
  const ownerId = await requireOwnerId();
  const [accounts, summary] = await Promise.all([
    listSavingsAccounts(ownerId),
    getSavingsSummary(ownerId),
  ]);

  return (
    <SavingsManager
      accounts={accounts}
      summary={summary}
      timeZone={APP_TIMEZONE}
    />
  );
}
