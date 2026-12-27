import Link from "next/link";

import { SearchIcon } from "@/components/icons";
import { formatOperationCount } from "@/lib/plural";
import type { CategoryDTO, PeriodView, TransactionType } from "@/types";

type PresetLinks = {
  today: string;
  week: string;
  current: string;
  previous: string;
  all: string;
};

type ExpenseFiltersProps = {
  categories: CategoryDTO[];
  period: PeriodView;
  categoryId?: string;
  type?: TransactionType;
  q?: string;
  presetLinks: PresetLinks;
  operationCount: number;
  invalidFilter: boolean;
};

const TABS: Array<{ key: keyof PresetLinks; label: string; preset: PeriodView["preset"] }> = [
  { key: "today", label: "Сегодня", preset: "today" },
  { key: "week", label: "Неделя", preset: "week" },
  { key: "current", label: "Месяц", preset: "current-month" },
  { key: "previous", label: "Прошлый", preset: "previous-month" },
  { key: "all", label: "Всё время", preset: "all" },
];

export function ExpenseFilters({
  categories,
  period,
  categoryId,
  type,
  q,
  presetLinks,
  operationCount,
  invalidFilter,
}: ExpenseFiltersProps) {
  const activeCategory = categories.find((category) => category.id === categoryId);

  return (
    <>
      <div className="expenses-heading">
        <div>
          <p className="eyebrow">История операций</p>
          <h2>Операции</h2>
          <p className="expenses-subtitle">
            {period.label} · {formatOperationCount(operationCount)}
            {activeCategory ? ` · ${activeCategory.name}` : ""}
            {type === "INCOME"
              ? " · только доходы"
              : type === "EXPENSE"
                ? " · только расходы"
                : ""}
          </p>
        </div>

        <div className="period-tabs" aria-label="Период">
          {TABS.map((tab) => (
            <Link
              key={tab.key}
              href={presetLinks[tab.key]}
              className={`period-tab${period.preset === tab.preset ? " is-active" : ""}`}
              aria-current={period.preset === tab.preset ? "page" : undefined}
            >
              {tab.label}
            </Link>
          ))}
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

      <form className="filters filters-extended" method="get" action="/">
        <label className="filter-field filter-search">
          <span>Поиск</span>
          <span className="input-with-icon">
            <SearchIcon width={16} height={16} />
            <input
              type="search"
              name="q"
              defaultValue={q ?? ""}
              placeholder="Название или комментарий"
              maxLength={120}
            />
          </span>
        </label>

        <label className="filter-field">
          <span>Тип</span>
          <select name="type" defaultValue={type ?? ""}>
            <option value="">Все типы</option>
            <option value="EXPENSE">Расходы</option>
            <option value="INCOME">Доходы</option>
          </select>
        </label>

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
          <button type="submit" className="primary-button filter-submit">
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
