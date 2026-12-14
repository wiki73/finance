import type { CSSProperties } from "react";

import { formatMoney } from "@/lib/format";
import type { FoodSummaryDTO } from "@/types";

type FoodBreakdownProps = {
  food: FoodSummaryDTO;
  periodLabel: string;
  currency: string;
};

export function FoodBreakdown({ food, periodLabel, currency }: FoodBreakdownProps) {
  return (
    <section className="panel food-panel" aria-labelledby="food-title">
      <div className="food-panel-head">
        <span className="food-panel-icon" aria-hidden="true">
          🥩
        </span>
        <div className="food-panel-copy">
          <p className="eyebrow">Еда по продуктам</p>
          <h2 id="food-title">На что ушли продукты</h2>
          <p>{periodLabel} · по позициям чеков</p>
        </div>
        <div className="food-panel-total">
          <span>По позициям чеков</span>
          <strong>{formatMoney(food.total, currency)}</strong>
          <small>{food.itemCount} поз.</small>
        </div>
      </div>

      {food.byGroup.length > 0 ? (
        <ul className="food-grid">
          {food.byGroup.map((item) => (
            <li
              key={item.group.id}
              className="food-card"
              style={
                {
                  "--food-color": item.group.color,
                } as CSSProperties
              }
            >
              <div className="food-card-head">
                <span className="food-card-icon" aria-hidden="true">
                  {item.group.icon}
                </span>
                <span className="food-card-share">{item.share}%</span>
              </div>
              <strong>{item.group.name}</strong>
              <span className="food-card-amount">
                {formatMoney(item.total, currency)}
              </span>
              <div className="food-card-track">
                <span style={{ width: `${Math.max(item.share, 3)}%` }} />
              </div>
              <small>{item.count} поз.</small>
            </li>
          ))}
        </ul>
      ) : (
        <div className="food-empty">
          <span aria-hidden="true">🧺</span>
          <p>
            Нет разобранных продуктовых чеков — добавьте чек, и здесь появится
            аналитика.
          </p>
        </div>
      )}

      <p className="food-note">
        Суммы по позициям чеков могут отличаться от итога из-за скидок и
        округлений.
      </p>
    </section>
  );
}
