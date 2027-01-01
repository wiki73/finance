import Link from "next/link";

import { CategoryManager } from "@/components/category-manager";
import { ExpenseFilters } from "@/components/expense-filters";
import { ExpenseList } from "@/components/expense-list";
import { FinanceKpiGrid } from "@/components/finance-kpi-grid";
import { ArrowUpRightIcon } from "@/components/icons";
import { QuickAddForm } from "@/components/quick-add-form";
import { APP_TIMEZONE } from "@/lib/config";
import { resolveExpenseFilter, getPresetPeriods } from "@/lib/filters";
import { formatMoney } from "@/lib/format";
import { requireOwnerId } from "@/lib/request-owner";
import { getFinanceAnalytics } from "@/lib/services/analytics";
import { listCategories, listFoodGroups } from "@/lib/services/categories";
import { listExpenses } from "@/lib/services/expenses";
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

export default async function FinancePage({ searchParams }: HomePageProps) {
  const ownerId = await requireOwnerId();
  const rawParams = await searchParams;
  const parsedQuery = expenseQuerySchema.safeParse(
    queryRecordFromSearchParams(rawParams),
  );
  const invalidFilter = !parsedQuery.success;
  const query: ExpenseQuery = parsedQuery.success ? parsedQuery.data : {};
  const filter = resolveExpenseFilter(query, APP_TIMEZONE);
  const presetPeriods = getPresetPeriods(APP_TIMEZONE);

  const [categories, foodGroups, expenses, summary, analytics] = await Promise.all([
    listCategories(ownerId),
    listFoodGroups(ownerId),
    listExpenses(ownerId, filter, 200),
    getSummary(ownerId, filter),
    getFinanceAnalytics(
      ownerId,
      {
        ...filter,
        categoryId: undefined,
        type: undefined,
        q: undefined,
      },
      APP_TIMEZONE,
    ),
  ]);

  function makeFilterHref(values: {
    from?: string;
    to?: string;
    allTime?: boolean;
  }): string {
    const params = new URLSearchParams();
    if (filter.categoryId) params.set("categoryId", filter.categoryId);
    if (filter.type) params.set("type", filter.type);
    if (filter.q) params.set("q", filter.q);
    if (values.allTime) params.set("range", "all");
    if (values.from) params.set("from", values.from);
    if (values.to) params.set("to", values.to);
    const queryString = params.toString();
    return queryString ? `/?${queryString}` : "/";
  }

  const presetLinks = {
    today: makeFilterHref({ from: presetPeriods.today.from, to: presetPeriods.today.to }),
    week: makeFilterHref({ from: presetPeriods.week.from, to: presetPeriods.week.to }),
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

  const operationCount =
    filter.type === "INCOME"
      ? summary.incomeCount
      : filter.type === "EXPENSE"
        ? summary.expenseCount
        : summary.expenseCount + summary.incomeCount;

  return (
    <div className="finance-page">
      <header className="page-heading-row">
        <div>
          <p className="eyebrow">{formatToday(APP_TIMEZONE)}</p>
          <h1 className="page-title">Финансы</h1>
          <p className="page-subtitle">
            Доходы и расходы, которые вы внесли вручную. Чеки и накопления
            учитываются отдельно.
          </p>
        </div>
        <div className="page-actions">
          <Link href="/finance/analytics" className="secondary-button">
            Аналитика
            <ArrowUpRightIcon width={16} height={16} />
          </Link>
          <CategoryManager categories={categories} foodGroups={foodGroups} />
        </div>
      </header>

      <FinanceKpiGrid analytics={analytics} timeZone={APP_TIMEZONE} />

      <section className="period-strip panel reveal-card" aria-label="Итоги выбранного периода">
        <div>
          <span>Период</span>
          <strong>{summary.period.label}</strong>
        </div>
        <div>
          <span>Доходы</span>
          <strong className="value-positive">{formatMoney(summary.income, summary.currency)}</strong>
        </div>
        <div>
          <span>Расходы</span>
          <strong>{formatMoney(summary.total, summary.currency)}</strong>
        </div>
        <div>
          <span>Разница</span>
          <strong className={summary.balance < 0 ? "value-negative" : "value-positive"}>
            {summary.balance > 0 ? "+" : summary.balance < 0 ? "−" : ""}
            {formatMoney(Math.abs(summary.balance), summary.currency)}
          </strong>
        </div>
      </section>

      <div className="workspace">
        <aside className="workspace-sidebar">
          <QuickAddForm
            categories={categories}
            timeZone={APP_TIMEZONE}
            defaultSpentAt={new Date().toISOString()}
          />
        </aside>

        <section className="panel expenses-panel" aria-labelledby="operations-title">
          <span id="operations-title" className="sr-only">
            История операций
          </span>
          <ExpenseFilters
            categories={categories}
            period={filter.period}
            categoryId={filter.categoryId}
            type={filter.type}
            q={filter.q}
            presetLinks={presetLinks}
            operationCount={operationCount}
            invalidFilter={invalidFilter}
          />
          <ExpenseList
            expenses={expenses}
            categories={categories}
            timeZone={APP_TIMEZONE}
            periodOperationCount={operationCount}
          />
        </section>
      </div>
    </div>
  );
}
