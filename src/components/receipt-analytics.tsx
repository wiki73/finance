import { FinanceBarChart } from "@/components/finance-charts";
import { AnimatedMoney } from "@/components/animated-money";
import { formatMoney, formatPercent, formatRelativeImportTime } from "@/lib/format";
import type { ReceiptAnalyticsDTO } from "@/types";

function groupColor(index: number): string {
  const colors = ["#5B8C51", "#D9774E", "#4F7CAC", "#B08B57", "#8A6BBE", "#3C8C8C", "#A6647C"];
  return colors[index % colors.length];
}

export function ReceiptAnalytics({
  analytics,
  timeZone,
}: {
  analytics: ReceiptAnalyticsDTO;
  timeZone: string;
}) {
  const dailyPoints = analytics.daily.map((point) => ({
    key: point.key,
    label: point.label,
    expense: point.total,
    income: 0,
  }));
  const monthlyPoints = analytics.monthly.map((point) => ({
    key: point.key,
    label: point.label,
    expense: point.total,
    income: 0,
  }));

  return (
    <div className="receipt-analytics">
      <section className="kpi-grid receipt-kpi-grid" aria-label="Показатели чеков">
        <article className="kpi-card kpi-card-primary reveal-card">
          <p className="kpi-label">Покупки по чекам</p>
          <AnimatedMoney amount={analytics.totalSpend} className="kpi-value kpi-value-large" />
          <p className="kpi-note">{analytics.receiptCount} распознанных чеков</p>
        </article>
        <article className="kpi-card reveal-card reveal-delay-1">
          <p className="kpi-label">Средний чек</p>
          <AnimatedMoney amount={analytics.averageReceipt} className="kpi-value" />
          <p className="kpi-note">{analytics.itemCount} товарных позиций</p>
        </article>
        <article className="kpi-card reveal-card reveal-delay-2">
          <p className="kpi-label">Разложено по категориям</p>
          <strong className="kpi-value">
            {analytics.itemCount === 0
              ? "0%"
              : `${Math.round((analytics.categorizedItemCount / analytics.itemCount) * 100)}%`}
          </strong>
          <p className="kpi-note">
            {analytics.uncategorizedItemCount} позиций без категории
          </p>
        </article>
        <article className="kpi-card reveal-card reveal-delay-3">
          <p className="kpi-label">Категорий в покупках</p>
          <strong className="kpi-value">{analytics.byCategory.filter((item) => item.category).length}</strong>
          <p className="kpi-note">Только аналитика чеков</p>
        </article>
      </section>

      <div className="analytics-grid analytics-grid-2">
        <section className="panel category-analytics-panel" aria-labelledby="receipt-categories-title">
          <div className="chart-head">
            <div>
              <p className="eyebrow">Продуктовая корзина</p>
              <h2 id="receipt-categories-title">Расходы по категориям товаров</h2>
            </div>
          </div>

          {analytics.byCategory.length === 0 ? (
            <div className="chart-empty">
              В чеках за период пока нет товарных позиций
            </div>
          ) : (
            <ul className="food-grid receipt-category-grid">
              {analytics.byCategory.map((item, index) => (
                <li
                  key={item.category?.id ?? "uncategorized"}
                  className="food-card"
                  style={
                    {
                      "--food-color": item.category?.color ?? groupColor(index),
                    } as React.CSSProperties
                  }
                >
                  <div className="food-card-head">
                    <span className="food-card-icon" aria-hidden="true">
                      {item.category?.icon ?? "❔"}
                    </span>
                    <span className="food-card-share">{item.share}%</span>
                  </div>
                  <strong>{item.category?.name ?? "Без категории"}</strong>
                  <span className="food-card-amount">{formatMoney(item.total)}</span>
                  <div className="food-card-track">
                    <span style={{ width: `${Math.max(item.share, 3)}%` }} />
                  </div>
                  <small>{item.itemCount} поз.</small>
                </li>
              ))}
            </ul>
          )}
          <p className="food-note">
            Сумма по позициям может отличаться от итога чека из-за скидок и округлений.
            Эти данные не попадают в финансовую статистику.
          </p>
        </section>

        <section className="panel top-products-panel" aria-labelledby="top-products-title">
          <div className="chart-head">
            <div>
              <p className="eyebrow">Частые покупки</p>
              <h2 id="top-products-title">Товары и изменение цен</h2>
            </div>
          </div>

          {analytics.topProducts.length === 0 ? (
            <div className="chart-empty">Недостаточно данных о товарах</div>
          ) : (
            <ul className="top-products-list">
              {analytics.topProducts.map((product) => (
                <li key={product.name}>
                  <div className="top-product-copy">
                    <strong>{product.name}</strong>
                    <span>
                      {product.occurrences} покупок ·{" "}
                      {product.lastPurchasedAt
                        ? formatRelativeImportTime(product.lastPurchasedAt, timeZone)
                        : "дата неизвестна"}
                    </span>
                  </div>
                  <div className="top-product-price">
                    <strong>{formatMoney(product.latestPrice)}</strong>
                    {product.previousPrice === null ? (
                      <small>мало данных для динамики</small>
                    ) : product.priceChangePercent === null ? (
                      <small>цена не изменилась</small>
                    ) : (
                      <small
                        className={
                          product.priceChangePercent > 0
                            ? "price-up"
                            : product.priceChangePercent < 0
                              ? "price-down"
                              : ""
                        }
                      >
                        {product.priceChangePercent > 0 ? "+" : ""}
                        {formatPercent(product.priceChangePercent)} к прошлой покупке
                      </small>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {dailyPoints.length > 0 ? (
        <FinanceBarChart
          title="Покупки по дням"
          subtitle={analytics.period.label}
          points={dailyPoints}
          emptyText="Нет распознанных чеков за период"
        />
      ) : null}

      <FinanceBarChart
        title="Покупки за 12 месяцев"
        subtitle="Динамика расходов по чекам"
        points={monthlyPoints}
        emptyText="Нет распознанных чеков за последний год"
      />
    </div>
  );
}
