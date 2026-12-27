import { AnimatedMoney } from "@/components/animated-money";
import { TrendUpIcon } from "@/components/icons";
import type { FinanceAnalyticsDTO } from "@/types";

type FinanceKpiGridProps = {
  analytics: FinanceAnalyticsDTO;
  timeZone: string;
};

function comparisonText(percent: number | null, delta: number): string {
  if (percent === null) {
    return delta > 0 ? "расходы появились в этом месяце" : "нет данных за прошлый месяц";
  }
  if (percent === 0) return "столько же, как в прошлом месяце";
  const direction = percent > 0 ? "больше" : "меньше";
  return `${Math.abs(percent)}% ${direction} к прошлому месяцу`;
}

export function FinanceKpiGrid({ analytics }: FinanceKpiGridProps) {
  return (
    <section className="kpi-grid" aria-label="Ключевые показатели финансов">
      <article className="kpi-card kpi-card-primary reveal-card">
        <p className="kpi-label">Расходы сегодня</p>
        <AnimatedMoney
          amount={analytics.todayExpense}
          className="kpi-value kpi-value-large"
        />
        <p className="kpi-note">Только операции из финансов</p>
      </article>

      <article className="kpi-card reveal-card reveal-delay-1">
        <p className="kpi-label">Расходы за неделю</p>
        <AnimatedMoney amount={analytics.weekExpense} className="kpi-value" />
        <p className="kpi-note">С понедельника по сегодня</p>
      </article>

      <article className="kpi-card reveal-card reveal-delay-2">
        <p className="kpi-label">Расходы за месяц</p>
        <AnimatedMoney amount={analytics.monthExpense} className="kpi-value" />
        <p className="kpi-note kpi-note-trend">
          <TrendUpIcon width={14} height={14} />
          {comparisonText(analytics.comparison.deltaExpensePercent, analytics.comparison.deltaExpense)}
        </p>
      </article>

      <article className="kpi-card reveal-card reveal-delay-3">
        <p className="kpi-label">Баланс месяца</p>
        <AnimatedMoney
          amount={analytics.monthBalance}
          className={`kpi-value${
            analytics.monthBalance < 0 ? " kpi-value-negative" : " kpi-value-positive"
          }`}
          signed
        />
        <p className="kpi-note">
          Доходы за месяц: <AnimatedMoney amount={analytics.monthIncome} />
        </p>
      </article>
    </section>
  );
}
