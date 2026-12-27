import Link from "next/link";

import type { CategoryDTO, PeriodView, TransactionType } from "@/types";

type PresetLinks = {
  today: string;
  week: string;
  current: string;
  previous: string;
  all: string;
};

type AnalyticsFiltersProps = {
  categories: CategoryDTO[];
  period: PeriodView;
  categoryId?: string;
  type?: TransactionType;
  presetLinks: PresetLinks;
  actionPath: string;
};

const TABS: Array<{ key: keyof PresetLinks; label: string; preset: PeriodView["preset"] }> = [
  { key: "today", label: "Сегодня", preset: "today" },
  { key: "week", label: "Неделя", preset: "week" },
  { key: "current", label: "Этот месяц", preset: "current-month" },
  { key: "previous", label: "Прошлый", preset: "previous-month" },
  { key: "all", label: "Всё время", preset: "all" },
];

export function AnalyticsFilters({
  categories,
  period,
  categoryId,
  type,
  presetLinks,
  actionPath,
}: AnalyticsFiltersProps) {
  return (
    <section className="panel analytics-filter-panel" aria-label="Фильтры аналитики">
      <div className="period-tabs period-tabs-full" aria-label="Период">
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

      <form className="filters filters-extended analytics-form" method="get" action={actionPath}>
        <label className="filter-field">
          <span>Тип</span>
          <select name="type" defaultValue={type ?? ""}>
            <option value="">Доходы и расходы</option>
            <option value="EXPENSE">Только расходы</option>
            <option value="INCOME">Только доходы</option>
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
            Применить
          </button>
          <Link href={actionPath} className="text-link">
            Сбросить
          </Link>
        </div>
      </form>
    </section>
  );
}
