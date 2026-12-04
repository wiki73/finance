import { CategoryManager } from "@/components/category-manager";
import { ExpenseFilters } from "@/components/expense-filters";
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
import { listCategories } from "@/lib/services/categories";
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

  const [categories, expenses, summary, receiptOverview, problemReceipts, attachableExpenses] =
    await Promise.all([
      listCategories(),
      listExpenses(filter),
      getSummary(filter),
      getReceiptOverview(),
      listProblemReceipts(20),
      listAttachableExpenses(50),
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
            <WalletIcon width={22} height={22} />
          </span>
          <span className="brand-copy">
            <strong>Траты</strong>
            <small>личный учёт</small>
          </span>
        </a>

        <div className="topbar-right">
          <span className="today-label">{formatToday(APP_TIMEZONE)}</span>
          <CategoryManager categories={categories} />
        </div>
      </header>

      <main id="main-content">
        <section className="page-intro">
          <div>
            <p className="eyebrow">Личные финансы</p>
            <h1>
              Деньги любят <span>ясность.</span>
            </h1>
          </div>
          <p className="intro-copy">
            Одна короткая запись вместо таблиц. Следите за тратами, замечайте
            привычки и оставляйте место для главного.
          </p>
        </section>

        <SummaryCard summary={summary} />

        <ReceiptSyncPanel
          overview={receiptOverview}
          timeZone={APP_TIMEZONE}
          accountingStartDate={accountingStartDate}
          allowedMerchants={allowedReceiptMerchants}
        />

        <div className="workspace">
          <aside className="workspace-sidebar">
            <QuickAddForm
              categories={categories}
              timeZone={APP_TIMEZONE}
              defaultSpentAt={new Date().toISOString()}
            />
            <div className="sidebar-note">
              <span className="note-mark" aria-hidden="true">
                ✦
              </span>
              <p>
                <strong>Маленькая привычка.</strong> Записывайте трату сразу после
                покупки — это занимает меньше времени, чем вспоминать её в конце
                месяца.
              </p>
            </div>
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

        <ProblemReceipts
          receipts={problemReceipts}
          totalCount={
            receiptOverview.counts.PENDING + receiptOverview.counts.FAILED
          }
          attachableExpenses={attachableExpenses}
          timeZone={APP_TIMEZONE}
        />
      </main>

      <footer className="site-footer">
        <span>Траты · {new Date().getFullYear()}</span>
        <span>Данные хранятся в вашей PostgreSQL</span>
      </footer>
    </div>
  );
}
