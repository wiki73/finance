import Link from "next/link";

import { formatExpenseCount } from "@/lib/plural";
import type { CategoryDTO, PeriodView } from "@/types";

type PresetLinks = {
  current: string;
  previous: string;
  all: string;
};

type ExpenseFiltersProps = {
  categories: CategoryDTO[];
  period: PeriodView;
  categoryId?: string;
  presetLinks: PresetLinks;
  expenseCount: number;
  invalidFilter: boolean;
};

export function ExpenseFilters({
  categories,
  period,
  categoryId,
  presetLinks,
  expenseCount,
  invalidFilter,
}: ExpenseFiltersProps) {
  const activeCategory = categories.find((category) => category.id === categoryId);

  return (
    <>
      <div className="expenses-heading">
        <div>
          <p className="eyebrow">История</p>
          <h2>Расходы</h2>
          <p className="expenses-subtitle">
            {period.label} · {formatExpenseCount(expenseCount)}
            {activeCategory ? ` · ${activeCategory.name}` : ""}
          </p>
        </div>

        <div className="period-tabs" aria-label="Период">
          <Link
            href={presetLinks.current}
            className={`period-tab${period.preset === "current-month" ? " is-active" : ""}`}
            aria-current={period.preset === "current-month" ? "page" : undefined}
          >
            Этот месяц
          </Link>
          <Link
            href={presetLinks.previous}
            className={`period-tab${period.preset === "previous-month" ? " is-active" : ""}`}
            aria-current={period.preset === "previous-month" ? "page" : undefined}
          >
            Прошлый
          </Link>
          <Link
            href={presetLinks.all}
            className={`period-tab${period.preset === "all" ? " is-active" : ""}`}
            aria-current={period.preset === "all" ? "page" : undefined}
          >
            Всё время
          </Link>
          {period.preset === "custom" ? (
            <span className="period-tab is-active period-tab-custom">Свой период</span>
          ) : null}
        </div>
      </div>

      {invalidFilter ? (
        <p className="filter-notice" role="status">
          Не удалось применить фильтр из адреса — показан текущий месяц.
        </p>
      ) : null}

      <form className="filters" method="get" action="/">
        <label className="filter-field filter-category">
          <span>Категория</span>
          <select name="categoryId" defaultValue={categoryId ?? ""}>
            <option value="">Все категории</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.icon} {category.name}
              </option>
            ))}
          </select>
        </label>

        <label className="filter-field">
          <span>С</span>
          <input type="date" name="from" defaultValue={period.from ?? ""} />
        </label>

        <label className="filter-field">
          <span>По</span>
          <input type="date" name="to" defaultValue={period.to ?? ""} />
        </label>

        <div className="filter-actions">
          <button type="submit" className="secondary-button filter-submit">
            Показать
          </button>
          <Link href="/" className="text-link">
            Сбросить
          </Link>
        </div>
      </form>
    </>
  );
}
