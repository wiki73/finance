import Link from "next/link";

import type { CategoryDTO, PeriodView, ReceiptStatus } from "@/types";

type PresetLinks = {
  today: string;
  week: string;
  current: string;
  previous: string;
  all: string;
};

type ReceiptFiltersProps = {
  groups: CategoryDTO[];
  period: PeriodView;
  categoryId?: string;
  status?: "PARSED" | "PENDING" | "FAILED" | "PROBLEM" | "ALL";
  presetLinks: PresetLinks;
};

const TABS: Array<{ key: keyof PresetLinks; label: string; preset: PeriodView["preset"] }> = [
  { key: "today", label: "Сегодня", preset: "today" },
  { key: "week", label: "Неделя", preset: "week" },
  { key: "current", label: "Месяц", preset: "current-month" },
  { key: "previous", label: "Прошлый", preset: "previous-month" },
  { key: "all", label: "Всё время", preset: "all" },
];

export function ReceiptFilters({
  groups,
  period,
  categoryId,
  status,
  presetLinks,
}: ReceiptFiltersProps) {
  return (
    <section className="panel receipt-filter-panel" aria-label="Фильтры чеков">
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

      <form className="filters filters-extended receipt-filters-form" method="get" action="/receipts">
        <label className="filter-field filter-category">
          <span>Категория товаров</span>
          <select name="categoryId" defaultValue={categoryId ?? ""}>
            <option value="">Все категории</option>
            {groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.icon} {group.name}
              </option>
            ))}
          </select>
        </label>

        <label className="filter-field">
          <span>Статус</span>
          <select name="status" defaultValue={status ?? "ALL"}>
            <option value="ALL">Все чеки</option>
            <option value="PARSED">Распознанные</option>
            <option value="PROBLEM">Проблемные</option>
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
          <Link href="/receipts" className="text-link">
            Сбросить
          </Link>
        </div>
      </form>
    </section>
  );
}
