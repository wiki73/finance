import Link from "next/link";

import { AiCategorizationPanel } from "@/components/ai-categorization-panel";
import { AnalyticsFilters } from "@/components/analytics-filters";
import {
  FinanceBarChart,
  FinanceCategoryBreakdown,
  MonthComparisonCard,
  TopExpensesList,
} from "@/components/finance-charts";
import { ArrowLeftIcon } from "@/components/icons";
import { APP_TIMEZONE } from "@/lib/config";
import { getPresetPeriods, resolveExpenseFilter } from "@/lib/filters";
import { formatMoney } from "@/lib/format";
import { requireOwnerId } from "@/lib/request-owner";
import { getFinanceAnalytics } from "@/lib/services/analytics";
import { getAiOverview } from "@/lib/services/ai";
import { listCategories } from "@/lib/services/categories";
import {
  expenseQuerySchema,
  queryRecordFromSearchParams,
  type ExpenseQuery,
} from "@/lib/validations/expense";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Аналитика",
};

type AnalyticsPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function FinanceAnalyticsPage({
  searchParams,
}: AnalyticsPageProps) {
  const ownerId = await requireOwnerId();
  const rawParams = await searchParams;
  const parsedQuery = expenseQuerySchema.safeParse(
    queryRecordFromSearchParams(rawParams),
  );
  const query: ExpenseQuery = parsedQuery.success ? parsedQuery.data : {};
  const filter = resolveExpenseFilter(query, APP_TIMEZONE);
  const presetPeriods = getPresetPeriods(APP_TIMEZONE);

  const [categories, analytics, aiOverview] = await Promise.all([
    listCategories(ownerId),
    getFinanceAnalytics(ownerId, filter, APP_TIMEZONE),
    getAiOverview(ownerId),
  ]);

  function makeHref(values: { from?: string; to?: string; allTime?: boolean }): string {
    const params = new URLSearchParams();
    if (filter.categoryId) params.set("categoryId", filter.categoryId);
    if (filter.type) params.set("type", filter.type);
    if (values.allTime) params.set("range", "all");
    if (values.from) params.set("from", values.from);
    if (values.to) params.set("to", values.to);
    const queryString = params.toString();
    return queryString
      ? `/finance/analytics?${queryString}`
      : "/finance/analytics";
  }

  const presetLinks = {
    today: makeHref({ from: presetPeriods.today.from, to: presetPeriods.today.to }),
    week: makeHref({ from: presetPeriods.week.from, to: presetPeriods.week.to }),
    current: makeHref({
      from: presetPeriods.current.from,
      to: presetPeriods.current.to,
    }),
    previous: makeHref({
      from: presetPeriods.previous.from,
      to: presetPeriods.previous.to,
    }),
    all: makeHref({ allTime: true }),
  };

  const selected = analytics.selected;

  return (
    <div className="analytics-page">
      <header className="page-heading-row">
        <div>
          <Link href="/" className="back-link">
            <ArrowLeftIcon width={16} height={16} />
            К финансам
          </Link>
          <h1 className="page-title">Финансовая аналитика</h1>
          <p className="page-subtitle">
            {analytics.period.label}. Показатели считаются только по операциям,
            добавленным в финансовый трекер.
          </p>
        </div>
      </header>

      <AnalyticsFilters
        categories={categories}
        period={analytics.period}
        categoryId={filter.categoryId}
        type={filter.type}
        presetLinks={presetLinks}
        actionPath="/finance/analytics"
      />

      <section className="analytics-summary-grid" aria-label="Итоги выбранного периода">
        <article className="kpi-card reveal-card">
          <p className="kpi-label">Доходы</p>
          <strong className="kpi-value value-positive">
            {formatMoney(selected.income)}
          </strong>
          <p className="kpi-note">{selected.incomeCount} операций</p>
        </article>
        <article className="kpi-card reveal-card reveal-delay-1">
          <p className="kpi-label">Расходы</p>
          <strong className="kpi-value">{formatMoney(selected.expense)}</strong>
          <p className="kpi-note">{selected.expenseCount} операций</p>
        </article>
        <article className="kpi-card reveal-card reveal-delay-2">
          <p className="kpi-label">Разница</p>
          <strong className={`kpi-value${selected.balance < 0 ? " kpi-value-negative" : " kpi-value-positive"}`}>
            {selected.balance > 0 ? "+" : selected.balance < 0 ? "−" : ""}
            {formatMoney(Math.abs(selected.balance))}
          </strong>
          <p className="kpi-note">Доходы минус расходы</p>
        </article>
        <article className="kpi-card reveal-card reveal-delay-3">
          <p className="kpi-label">Средние расходы в день</p>
          <strong className="kpi-value">{formatMoney(analytics.averageDailyExpense)}</strong>
          <p className="kpi-note">
            {analytics.activeDays > 0
              ? `за ${analytics.activeDays} дн. периода`
              : "нет данных"}
          </p>
        </article>
      </section>

      <div className="analytics-grid">
        {analytics.daily.length > 0 ? (
          <FinanceBarChart
            title="Расходы и доходы по дням"
            subtitle={analytics.period.label}
            points={analytics.daily}
            showIncome
          />
        ) : null}

        <FinanceBarChart
          title="Динамика за 12 месяцев"
          subtitle="История изменения расходов и доходов"
          points={analytics.monthly}
          showIncome
        />
      </div>

      <div className="analytics-grid analytics-grid-2">
        <MonthComparisonCard comparison={analytics.comparison} />
        <FinanceCategoryBreakdown
          items={analytics.byCategory}
          total={selected.expense}
        />
      </div>

      <TopExpensesList items={analytics.topExpenses} timeZone={APP_TIMEZONE} />

      <AiCategorizationPanel overview={aiOverview} />
    </div>
  );
}
