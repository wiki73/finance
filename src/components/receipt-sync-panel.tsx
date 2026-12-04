"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { CloseIcon, MailIcon, RefreshIcon, SpinnerIcon } from "@/components/icons";
import { syncReceiptsAction } from "@/app/actions/receipts";
import { formatRelativeImportTime } from "@/lib/format";
import type { ReceiptOverview } from "@/types";

type ReceiptSyncPanelProps = {
  overview: ReceiptOverview;
  timeZone: string;
  accountingStartDate: string;
  allowedMerchants: string[];
};

type Notice =
  | { kind: "success"; title: string; details: string }
  | { kind: "error"; title: string; details: string };

export function ReceiptSyncPanel({
  overview,
  timeZone,
  accountingStartDate,
  allowedMerchants,
}: ReceiptSyncPanelProps) {
  const router = useRouter();
  const [isSyncing, setIsSyncing] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const problemCount = overview.counts.PENDING + overview.counts.FAILED;
  const merchantLabel = allowedMerchants.join(", ");
  const accountingStartLabel = new Intl.DateTimeFormat("ru-RU", {
    timeZone,
    day: "numeric",
    month: "long",
    year: "numeric",
  })
    .format(new Date(`${accountingStartDate}T12:00:00Z`))
    .replace(" г.", "");

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 9000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  async function handleSync() {
    setIsSyncing(true);
    setNotice(null);

    try {
      const result = await syncReceiptsAction();

      if (!result.ok) {
        setNotice({
          kind: "error",
          title: "Не удалось синхронизировать",
          details: result.message,
        });
        return;
      }

      const { stats } = result;
      const parts = [
        `импортировано: ${stats.imported}`,
        `пропущено: ${stats.skipped}`,
        `на проверку: ${stats.pending}`,
        `ошибок: ${stats.failed}`,
      ];

      setNotice({
        kind: "success",
        title: "Синхронизация завершена",
        details: parts.join(" · "),
      });
      router.refresh();
    } catch {
      setNotice({
        kind: "error",
        title: "Не удалось синхронизировать",
        details: "Сервер не ответил. Проверьте подключение и настройки почты",
      });
    } finally {
      setIsSyncing(false);
    }
  }

  return (
    <>
      <section className="panel sync-panel" aria-labelledby="sync-title">
        <div className="sync-intro">
          <span className="sync-icon" aria-hidden="true">
            <MailIcon width={24} height={24} />
          </span>
          <div>
            <p className="eyebrow">Автоматизация</p>
            <h2 id="sync-title">Чеки из почты</h2>
            <p className="sync-copy">
              Gmail по IMAP · только {merchantLabel} · учёт с{" "}
              {accountingStartLabel} ·{" "}
              {overview.latestImportAt
                ? `последний импорт ${formatRelativeImportTime(
                    overview.latestImportAt,
                    timeZone,
                  )}`
                : "импорта ещё не было"}
            </p>
          </div>
        </div>

        <div className="sync-metrics" aria-label="Статистика чеков">
          <div>
            <strong>{overview.counts.PARSED}</strong>
            <span>импортировано</span>
          </div>
          <div className={problemCount > 0 ? "sync-metric-attention" : undefined}>
            <strong>{problemCount}</strong>
            <span>требуют внимания</span>
          </div>
        </div>

        <div className="sync-action">
          <span className="sync-start-note">
            Только {merchantLabel} · письма до {accountingStartLabel} не импортируются
          </span>
          <button
            type="button"
            className="primary-button sync-button"
            onClick={handleSync}
            disabled={isSyncing}
          >
            {isSyncing ? (
              <SpinnerIcon className="spinner" />
            ) : (
              <RefreshIcon width={18} height={18} />
            )}
            {isSyncing ? "Синхронизируем…" : "Синхронизировать чеки из почты"}
          </button>
        </div>
      </section>

      {notice ? (
        <div
          className={`sync-toast sync-toast-${notice.kind}`}
          role="status"
          aria-live="polite"
        >
          <div>
            <strong>{notice.title}</strong>
            <p>{notice.details}</p>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={() => setNotice(null)}
            aria-label="Закрыть уведомление"
          >
            <CloseIcon />
          </button>
        </div>
      ) : null}
    </>
  );
}
