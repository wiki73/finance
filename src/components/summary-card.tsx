import type { CSSProperties } from "react";

import { formatExpenseCount } from "@/lib/plural";
import { formatMoney } from "@/lib/format";
import type { SummaryDTO } from "@/types";

type SummaryCardProps = {
  summary: SummaryDTO;
};

export function SummaryCard({ summary }: SummaryCardProps) {
  const topCategories = summary.byCategory.slice(0, 4);
  const remainingCategories = summary.byCategory.length - topCategories.length;
  const average = summary.expenseCount > 0 ? summary.total / summary.expenseCount : 0;

  return (
    <section className="summary-card" aria-labelledby="summary-title">
      <div className="summary-glow" aria-hidden="true" />
      <div className="summary-main">
        <p className="summary-eyebrow">
          <span className="live-dot" aria-hidden="true" />
          Сводка · {summary.period.label}
        </p>
        <h2 id="summary-title" className="summary-total">
          {formatMoney(summary.total, summary.currency)}
        </h2>
        <p className="summary-subtitle">
          {summary.expenseCount > 0
            ? `${formatExpenseCount(summary.expenseCount)} за период`
            : "Пока нет ни одного расхода за этот период"}
        </p>

        <dl className="summary-stats">
          <div>
            <dt>Записей</dt>
            <dd>{summary.expenseCount}</dd>
          </div>
          <div>
            <dt>Средний расход</dt>
            <dd>{formatMoney(Math.round(average), summary.currency)}</dd>
          </div>
          <div>
            <dt>Категорий</dt>
            <dd>{summary.byCategory.length}</dd>
          </div>
        </dl>
      </div>

      <div className="summary-breakdown">
        <div className="summary-breakdown-head">
          <h3>По категориям</h3>
          <span>{summary.period.allTime ? "всё время" : "за период"}</span>
        </div>

        {topCategories.length > 0 ? (
          <ul className="category-breakdown">
            {topCategories.map((item) => (
              <li
                key={item.category.id}
                className="category-bar-row"
                style={
                  {
                    "--category-color": item.category.color,
                  } as CSSProperties
                }
              >
                <span className="category-bar-icon" aria-hidden="true">
                  {item.category.icon}
                </span>
                <div className="category-bar-body">
                  <div className="category-bar-label">
                    <span>{item.category.name}</span>
                    <strong>{formatMoney(item.total, summary.currency)}</strong>
                  </div>
                  <div className="category-bar-track">
                    <span style={{ width: `${Math.max(item.share, 2)}%` }} />
                  </div>
                </div>
                <span className="category-bar-share">{item.share}%</span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="breakdown-empty">
            <span aria-hidden="true">◎</span>
            <p>Добавьте расход — здесь появится структура трат по категориям.</p>
          </div>
        )}

        {remainingCategories > 0 ? (
          <p className="breakdown-more">
            Ещё {remainingCategories}{" "}
            {remainingCategories % 10 === 1 && remainingCategories % 100 !== 11
              ? "категория"
              : "категории"}{" "}
            в списке ниже
          </p>
        ) : null}
      </div>
    </section>
  );
}
