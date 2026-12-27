import Link from "next/link";

import { ReceiptIcon } from "@/components/icons";
import { formatDateTime, formatMoney, formatRelativeImportTime } from "@/lib/format";
import type { ProblemReceiptDTO } from "@/types";

type ProblemReceiptsProps = {
  receipts: ProblemReceiptDTO[];
  totalCount: number;
  timeZone: string;
};

function statusLabel(status: ProblemReceiptDTO["status"]): string {
  if (status === "FAILED") return "Ошибка разбора";
  return "Нужна проверка";
}

export function ProblemReceipts({
  receipts,
  totalCount,
  timeZone,
}: ProblemReceiptsProps) {
  return (
    <section
      id="problem-receipts"
      className="panel problem-receipts-panel"
      aria-labelledby="problem-receipts-title"
    >
      <div className="problem-heading">
        <div>
          <p className="eyebrow">Требуют внимания</p>
          <h2 id="problem-receipts-title">Проблемные чеки</h2>
        </div>
        <span className="problem-count">{totalCount}</span>
      </div>

      {receipts.length === 0 ? (
        <div className="problem-empty">
          <span aria-hidden="true">✓</span>
          <p>Нераспознанных чеков нет — всё разобрано.</p>
        </div>
      ) : (
        <ul className="problem-list">
          {receipts.map((receipt) => (
            <li key={receipt.id} className="problem-card">
              <span
                className={`receipt-status receipt-status-${receipt.status.toLowerCase()}`}
              >
                {statusLabel(receipt.status)}
              </span>
              <div className="problem-card-copy">
                <h3>{receipt.merchant || receipt.subject || "Письмо без темы"}</h3>
                <p>
                  {receipt.total !== null
                    ? `${formatMoney(receipt.total, receipt.currency)} · `
                    : ""}
                  {receipt.spentAt
                    ? formatDateTime(receipt.spentAt, timeZone)
                    : receipt.receivedAt
                      ? formatRelativeImportTime(receipt.receivedAt, timeZone)
                      : "дата не распознана"}
                  {receipt.itemCount > 0 ? ` · ${receipt.itemCount} поз.` : ""}
                </p>
                {receipt.parseError ? (
                  <span className="problem-reason">{receipt.parseError}</span>
                ) : null}
              </div>
              <Link
                href={`/receipts/${receipt.id}`}
                className="secondary-button problem-open"
              >
                <ReceiptIcon width={16} height={16} />
                Посмотреть
              </Link>
            </li>
          ))}
        </ul>
      )}

      {totalCount > receipts.length ? (
        <p className="problem-limit">
          Показаны последние {receipts.length} из {totalCount} проблемных чеков.
        </p>
      ) : null}
    </section>
  );
}
