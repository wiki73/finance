import type { CSSProperties } from "react";

import { formatDateTime, formatMoney, formatPercent } from "@/lib/format";
import type {
  FinanceChartPointDTO,
  MonthComparisonDTO,
  SummaryCategoryDTO,
  TopExpenseDTO,
} from "@/types";

type FinanceBarChartProps = {
  title: string;
  subtitle?: string;
  points: FinanceChartPointDTO[];
  currency?: string;
  showIncome?: boolean;
  emptyText?: string;
};

export function FinanceBarChart({
  title,
  subtitle,
  points,
  currency = "RUB",
  showIncome = false,
  emptyText = "Нет данных за выбранный период",
}: FinanceBarChartProps) {
  const max = Math.max(
    1,
    ...points.map((point) =>
      showIncome ? Math.max(point.expense, point.income) : point.expense,
    ),
  );
  const hasData = points.some(
    (point) => point.expense > 0 || (showIncome && point.income > 0),
  );

  return (
    <section className="panel chart-panel" aria-label={title}>
      <div className="chart-head">
        <div>
          <p className="eyebrow">Динамика</p>
          <h2>{title}</h2>
          {subtitle ? <p className="chart-subtitle">{subtitle}</p> : null}
        </div>
        {showIncome ? (
          <div className="chart-legend" aria-label="Легенда">
            <span><i className="legend-dot legend-expense" />Расходы</span>
            <span><i className="legend-dot legend-income" />Доходы</span>
          </div>
        ) : null}
      </div>

      {!hasData ? (
        <div className="chart-empty">{emptyText}</div>
      ) : (
        <div className="chart-scroll">
          <div
            className={`bar-chart${showIncome ? " bar-chart-double" : ""}`}
            role="img"
            aria-label={`${title}: ${points
              .map((point) => `${point.label} — ${formatMoney(point.expense, currency)}`)
              .join("; ")}`}
          >
            {points.map((point, index) => {
              const expenseHeight = Math.max(
                point.expense > 0 ? 4 : 0,
                (point.expense / max) * 100,
              );
              const incomeHeight = Math.max(
                point.income > 0 ? 4 : 0,
                (point.income / max) * 100,
              );
              return (
                <div key={point.key} className="bar-group">
                  <div className="bar-track">
                    <div
                      className="bar-fill bar-fill-expense"
                      style={
                        {
                          "--bar-height": `${expenseHeight}%`,
                          "--bar-delay": `${Math.min(index * 22, 280)}ms`,
                        } as CSSProperties
                      }
                      title={`${point.label}: расходы ${formatMoney(point.expense, currency)}`}
                    />
                    {showIncome ? (
                      <div
                        className="bar-fill bar-fill-income"
                        style={
                          {
                            "--bar-height": `${incomeHeight}%`,
                            "--bar-delay": `${Math.min(index * 22, 280)}ms`,
                          } as CSSProperties
                        }
                        title={`${point.label}: доходы ${formatMoney(point.income, currency)}`}
                      />
                    ) : null}
                  </div>
                  <span className="bar-label">{point.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

export function FinanceCategoryBreakdown({
  items,
  total,
  currency = "RUB",
}: {
  items: SummaryCategoryDTO[];
  total: number;
  currency?: string;
}) {
  return (
    <section className="panel category-analytics-panel" aria-labelledby="finance-categories-title">
      <div className="chart-head">
        <div>
          <p className="eyebrow">Структура</p>
          <h2 id="finance-categories-title">Расходы по категориям</h2>
          <p className="chart-subtitle">
            Всего {formatMoney(total, currency)} за выбранный период
          </p>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="chart-empty">Нет расходов для разбивки по категориям</div>
      ) : (
        <ul className="category-breakdown category-breakdown-analytics">
          {items.map((item) => (
            <li
              key={item.category.id}
              className="category-bar-row"
              style={{ "--category-color": item.category.color } as CSSProperties}
            >
              <span className="category-bar-icon" aria-hidden="true">
                {item.category.icon}
              </span>
              <div className="category-bar-body">
                <div className="category-bar-label">
                  <span>{item.category.name}</span>
                  <strong>{formatMoney(item.total, currency)}</strong>
                </div>
                <div className="category-bar-track">
                  <span style={{ width: `${Math.max(item.share, 2)}%` }} />
                </div>
              </div>
              <span className="category-bar-share">{item.share}%</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function MonthComparisonCard({
  comparison,
  currency = "RUB",
}: {
  comparison: MonthComparisonDTO;
  currency?: string;
}) {
  const percent = comparison.deltaExpensePercent;
  const trendClass =
    comparison.deltaExpense > 0
      ? "is-up"
      : comparison.deltaExpense < 0
        ? "is-down"
        : "is-flat";
  const changeLabel =
    percent === null
      ? comparison.currentExpense > 0
        ? "В прошлом месяце расходов не было"
        : "Нет данных"
      : `${percent > 0 ? "+" : ""}${formatPercent(percent)} к прошлому месяцу`;

  return (
    <section className={`panel comparison-card ${trendClass}`} aria-labelledby="comparison-title">
      <p className="eyebrow">Сравнение месяцев</p>
      <h2 id="comparison-title">Текущий месяц к предыдущему</h2>
      <div className="comparison-grid">
        <div>
          <span>Сейчас</span>
          <strong>{formatMoney(comparison.currentExpense, currency)}</strong>
        </div>
        <div>
          <span>Предыдущий</span>
          <strong>{formatMoney(comparison.previousExpense, currency)}</strong>
        </div>
      </div>
      <p className="comparison-delta">{changeLabel}</p>
      <p className="comparison-note">
        Доходы: {formatMoney(comparison.currentIncome, currency)} сейчас ·{" "}
        {formatMoney(comparison.previousIncome, currency)} ранее
      </p>
    </section>
  );
}

export function TopExpensesList({
  items,
  timeZone,
  currency = "RUB",
}: {
  items: TopExpenseDTO[];
  timeZone: string;
  currency?: string;
}) {
  return (
    <section className="panel top-expenses-panel" aria-labelledby="top-expenses-title">
      <div className="chart-head">
        <div>
          <p className="eyebrow">Крупнейшие траты</p>
          <h2 id="top-expenses-title">Самые крупные расходы</h2>
        </div>
      </div>
      {items.length === 0 ? (
        <div className="chart-empty">За выбранный период расходов нет</div>
      ) : (
        <ol className="top-expenses-list">
          {items.map((item, index) => (
            <li key={item.id}>
              <span className="top-expense-rank">{index + 1}</span>
              <span
                className="expense-avatar"
                style={{ "--category-color": item.category.color } as CSSProperties}
                aria-hidden="true"
              >
                {item.category.icon}
              </span>
              <div className="top-expense-copy">
                <strong>{item.merchant || item.note || item.category.name}</strong>
                <span>
                  {formatDateTime(item.spentAt, timeZone)} · {item.category.name}
                </span>
              </div>
              <strong className="top-expense-amount">
                {formatMoney(item.amount, currency)}
              </strong>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
