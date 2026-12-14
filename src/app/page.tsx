import { AiCategorizationPanel } from "@/components/ai-categorization-panel";
import { CategoryManager } from "@/components/category-manager";
import { ExpenseFilters } from "@/components/expense-filters";
import { FoodBreakdown } from "@/components/food-breakdown";
import { ExpenseList } from "@/components/expense-list";
import { WalletIcon } from "@/components/icons";
import { ProblemReceipts } from "@/components/problem-receipts";
import { QuickAddForm } from "@/components/quick-add-form";
import { ReceiptSyncPanel } from "@/components/receipt-sync-panel";
import { SummaryCard } from "@/components/summary-card";
import { APP_TIMEZONE } from "@/lib/config";
import { toDateOnlyString } from "@/lib/dates";
import {
  getAllowedReceiptMerchants,
  getAccountingStartDate,
} from "@/lib/receipts/config";
import { resolveExpenseFilter, getPresetPeriods } from "@/lib/filters";
import { getAiOverview } from "@/lib/services/ai";
import {
  listCategories,
  listFoodGroups,
} from "@/lib/services/categories";
import {
  listAttachableExpenses,
  listExpenses,
} from "@/lib/services/expenses";
import {
  getReceiptOverview,
  listProblemReceipts,
} from "@/lib/services/receipts";
import { getSummary } from "@/lib/services/summary";
import {
  expenseQuerySchema,
  queryRecordFromSearchParams,
  type ExpenseQuery,
} from "@/lib/validations/expense";

export const dynamic = "force-dynamic";

type HomePageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function formatToday(timeZone: string): string {
  const label = new Intl.DateTimeFormat("ru-RU", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const rawParams = await searchParams;
  const parsedQuery = expenseQuerySchema.safeParse(
    queryRecordFromSearchParams(rawParams),
  );
  const invalidFilter = !parsedQuery.success;
  const query: ExpenseQuery = parsedQuery.success ? parsedQuery.data : {};
  const filter = resolveExpenseFilter(query, APP_TIMEZONE);
  const presetPeriods = getPresetPeriods(APP_TIMEZONE);
  const accountingStartDate = toDateOnlyString(getAccountingStartDate());
  const allowedReceiptMerchants = getAllowedReceiptMerchants();

  const [
    categories,
    foodGroups,
    expenses,
    summary,
    receiptOverview,
    problemReceipts,
    attachableExpenses,
    aiOverview,
  ] = await Promise.all([
    listCategories(),
    listFoodGroups(),
    listExpenses(filter),
    getSummary(filter),
    getReceiptOverview(),
    listProblemReceipts(20),
    listAttachableExpenses(50),
    getAiOverview(),
  ]);

  function makeFilterHref(values: {
    from?: string;
    to?: string;
    allTime?: boolean;
  }): string {
    const params = new URLSearchParams();
    if (filter.categoryId) params.set("categoryId", filter.categoryId);
    if (values.allTime) params.set("range", "all");
    if (values.from) params.set("from", values.from);
    if (values.to) params.set("to", values.to);
    const queryString = params.toString();
    return queryString ? `/?${queryString}` : "/";
  }

  const presetLinks = {
    current: makeFilterHref({
      from: presetPeriods.current.from,
      to: presetPeriods.current.to,
    }),
    previous: makeFilterHref({
      from: presetPeriods.previous.from,
      to: presetPeriods.previous.to,
    }),
    all: makeFilterHref({ allTime: true }),
  };

  return (
    <div className="page-shell">
      <a className="skip-link" href="#main-content">
        Перейти к содержимому
      </a>

      <header className="topbar">
        <a href="/" className="brand">
          <span className="brand-mark" aria-hidden="true">
            <WalletIcon width={23} height={23} />
          </span>
          <span className="brand-copy">
            <strong>Траты</strong>
          </span>
        </a>

        <div className="topbar-right">
          <span className="today-label">{formatToday(APP_TIMEZONE)}</span>
          <CategoryManager categories={categories} foodGroups={foodGroups} />
        </div>
      </header>

      <main id="main-content">
        <h1 className="sr-only">Траты — личный учёт расходов</h1>

        <SummaryCard summary={summary} />

        <FoodBreakdown
          food={summary.food}
          periodLabel={summary.period.label}
          currency={summary.currency}
        />

        <ReceiptSyncPanel
          overview={receiptOverview}
          timeZone={APP_TIMEZONE}
          accountingStartDate={accountingStartDate}
          allowedMerchants={allowedReceiptMerchants}
        />

        <AiCategorizationPanel overview={aiOverview} />

        <div className="workspace">
          <aside className="workspace-sidebar">
            <QuickAddForm
              categories={categories}
              timeZone={APP_TIMEZONE}
              defaultSpentAt={new Date().toISOString()}
            />
          </aside>

          <section className="panel expenses-panel" aria-labelledby="expenses-title">
            <span id="expenses-title" className="sr-only">
              История расходов
            </span>
            <ExpenseFilters
              categories={categories}
              period={filter.period}
              categoryId={filter.categoryId}
              presetLinks={presetLinks}
              expenseCount={summary.expenseCount}
              invalidFilter={invalidFilter}
            />
            <ExpenseList
              expenses={expenses}
              categories={categories}
              timeZone={APP_TIMEZONE}
              periodExpenseCount={summary.expenseCount}
            />
          </section>
        </div>

        {receiptOverview.counts.PENDING + receiptOverview.counts.FAILED > 0 ? (
          <ProblemReceipts
            receipts={problemReceipts}
            totalCount={
              receiptOverview.counts.PENDING + receiptOverview.counts.FAILED
            }
            attachableExpenses={attachableExpenses}
            timeZone={APP_TIMEZONE}
          />
        ) : null}
      </main>

      <footer className="site-footer">
        <span>Траты · {new Date().getFullYear()}</span>
      </footer>
    </div>
  );
}
