import Link from "next/link";

import { ProblemReceipts } from "@/components/problem-receipts";
import { ReceiptAnalytics } from "@/components/receipt-analytics";
import { ReceiptFilters } from "@/components/receipt-filters";
import { ReceiptSyncPanel } from "@/components/receipt-sync-panel";
import { ArrowUpRightIcon, ReceiptIcon } from "@/components/icons";
import { APP_TIMEZONE } from "@/lib/config";
import { toDateOnlyString } from "@/lib/dates";
import { resolveDateRangeFilter } from "@/lib/filters";
import { formatDateTime, formatMoney } from "@/lib/format";
import {
  getAllowedReceiptMerchants,
  getAccountingStartDate,
} from "@/lib/receipts/config";
import {
  getReceiptAnalytics,
  getReceiptOverview,
  listProblemReceipts,
  listReceipts,
} from "@/lib/services/receipts";
import { listFoodGroups } from "@/lib/services/categories";
import { getPresetPeriods } from "@/lib/filters";
import { requireOwnerId } from "@/lib/request-owner";
import { queryRecordFromSearchParams } from "@/lib/validations/expense";
import { receiptQuerySchema } from "@/lib/validations/receipt";
import type { ReceiptStatus } from "@/types";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Чеки",
};

type ReceiptsPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function statusLabel(status: ReceiptStatus): string {
  if (status === "PARSED") return "Распознан";
  if (status === "FAILED") return "Ошибка";
  return "На проверке";
}

export default async function ReceiptsPage({ searchParams }: ReceiptsPageProps) {
  const ownerId = await requireOwnerId();
  const rawParams = await searchParams;
  const parsedQuery = receiptQuerySchema.safeParse(
    queryRecordFromSearchParams(rawParams),
  );
  const query = parsedQuery.success ? parsedQuery.data : {};
  const resolved = resolveDateRangeFilter(query, APP_TIMEZONE);
  const status = query.status ?? "ALL";
  const presetPeriods = getPresetPeriods(APP_TIMEZONE);

  const [groups, receipts, analytics, overview, problems] = await Promise.all([
    listFoodGroups(ownerId),
    listReceipts(
      ownerId,
      { ...resolved, status, categoryId: query.categoryId },
      100,
    ),
    getReceiptAnalytics(
      ownerId,
      { ...resolved, categoryId: query.categoryId },
      APP_TIMEZONE,
    ),
    getReceiptOverview(ownerId),
    listProblemReceipts(ownerId, 10),
  ]);

  const problemCount = overview.counts.PENDING + overview.counts.FAILED;
  const accountingStartDate = toDateOnlyString(getAccountingStartDate());
  const allowedMerchants = getAllowedReceiptMerchants();

  function makeHref(values: { from?: string; to?: string; allTime?: boolean }): string {
    const params = new URLSearchParams();
    if (query.categoryId) params.set("categoryId", query.categoryId);
    if (status && status !== "ALL") params.set("status", status);
    if (values.allTime) params.set("range", "all");
    if (values.from) params.set("from", values.from);
    if (values.to) params.set("to", values.to);
    const queryString = params.toString();
    return queryString ? `/receipts?${queryString}` : "/receipts";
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

  return (
    <div className="receipts-page">
      <header className="page-heading-row">
        <div>
          <p className="eyebrow">Пятёрочка · Gmail IMAP</p>
          <h1 className="page-title">Чеки</h1>
          <p className="page-subtitle">
            Отдельный раздел покупок: список чеков, товары по категориям и
            динамика цен. Данные чеков не добавляются в финансы автоматически.
          </p>
        </div>
      </header>

      <ReceiptSyncPanel
        overview={overview}
        timeZone={APP_TIMEZONE}
        accountingStartDate={accountingStartDate}
        allowedMerchants={allowedMerchants}
      />

      <ReceiptFilters
        groups={groups}
        period={resolved.period}
        categoryId={query.categoryId}
        status={status}
        presetLinks={presetLinks}
      />

      <section className="panel receipt-list-panel" aria-labelledby="receipt-list-title">
        <div className="chart-head">
          <div>
            <p className="eyebrow">Полученные документы</p>
            <h2 id="receipt-list-title">Список чеков</h2>
            <p className="chart-subtitle">
              {resolved.period.label} · показано {receipts.length}
            </p>
          </div>
        </div>

        {receipts.length === 0 ? (
          <div className="empty-state receipt-empty">
            <span className="empty-icon" aria-hidden="true">
              <ReceiptIcon width={28} height={28} />
            </span>
            <h3>Чеков за период нет</h3>
            <p>
              Нажмите «Синхронизировать чеки» или измените период фильтра.
            </p>
          </div>
        ) : (
          <ul className="receipt-card-grid">
            {receipts.map((receipt) => {
              const dateValue = receipt.spentAt ?? receipt.receivedAt;
              return (
                <li key={receipt.id}>
                  <Link href={`/receipts/${receipt.id}`} className="receipt-card">
                    <div className="receipt-card-top">
                      <span className={`receipt-status receipt-status-${receipt.status.toLowerCase()}`}>
                        {statusLabel(receipt.status)}
                      </span>
                      {dateValue ? (
                        <time dateTime={dateValue}>
                          {formatDateTime(dateValue, APP_TIMEZONE)}
                        </time>
                      ) : (
                        <span>Дата не распознана</span>
                      )}
                    </div>
                    <div className="receipt-card-main">
                      <div>
                        <h3>{receipt.merchant || receipt.subject || "Чек без названия"}</h3>
                        <p>{receipt.itemCount} товарных позиций</p>
                      </div>
                      <strong>
                        {receipt.total !== null
                          ? formatMoney(receipt.total, receipt.currency)
                          : "Сумма не распознана"}
                      </strong>
                    </div>
                    <span className="receipt-card-link">
                      Открыть чек
                      <ArrowUpRightIcon width={15} height={15} />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <ReceiptAnalytics analytics={analytics} timeZone={APP_TIMEZONE} />

      {problemCount > 0 ? (
        <ProblemReceipts
          receipts={problems}
          totalCount={problemCount}
          timeZone={APP_TIMEZONE}
        />
      ) : null}
    </div>
  );
}
