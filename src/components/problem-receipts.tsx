"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { ReceiptIcon, RefreshIcon, SpinnerIcon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { parseApiError } from "@/lib/api/client";
import {
  formatDateTime,
  formatMoney,
  formatRelativeImportTime,
} from "@/lib/format";
import type {
  AttachableExpenseDTO,
  ProblemReceiptDTO,
  ReceiptDetailDTO,
} from "@/types";

type ProblemReceiptsProps = {
  receipts: ProblemReceiptDTO[];
  totalCount: number;
  attachableExpenses: AttachableExpenseDTO[];
  timeZone: string;
};

function statusLabel(status: ProblemReceiptDTO["status"]): string {
  if (status === "FAILED") return "Ошибка разбора";
  return "Нужна проверка";
}

export function ProblemReceipts({
  receipts,
  totalCount,
  attachableExpenses,
  timeZone,
}: ProblemReceiptsProps) {
  const [selected, setSelected] = useState<ProblemReceiptDTO | null>(null);

  return (
    <section
      id="problem-receipts"
      className="panel problem-receipts-panel"
      aria-labelledby="problem-receipts-title"
    >
      <div className="problem-heading">
        <div>
          <p className="eyebrow">Разбор почты</p>
          <h2 id="problem-receipts-title">Проблемные чеки</h2>
          <p className="problem-subtitle">
            Письма других ОФД и чеки с ошибкой разбора. Откройте чек, проверьте
            содержимое и привяжите его к подходящему расходу.
          </p>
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
                <h3>{receipt.subject || "Письмо без темы"}</h3>
                <p>
                  {receipt.senderEmail || "Неизвестный отправитель"}
                  {receipt.receivedAt
                    ? ` · ${formatRelativeImportTime(receipt.receivedAt, timeZone)}`
                    : ""}
                  {receipt.itemCount > 0
                    ? ` · ${receipt.itemCount} поз.`
                    : ""}
                </p>
                {receipt.parseError ? (
                  <span className="problem-reason">{receipt.parseError}</span>
                ) : null}
              </div>
              <button
                type="button"
                className="secondary-button problem-open"
                onClick={() => setSelected(receipt)}
              >
                <ReceiptIcon width={16} height={16} />
                Посмотреть
              </button>
            </li>
          ))}
        </ul>
      )}

      {totalCount > receipts.length ? (
        <p className="problem-limit">
          Показаны последние {receipts.length} из {totalCount} проблемных чеков.
        </p>
      ) : null}

      {selected ? (
        <ProblemReceiptDialog
          receipt={selected}
          attachableExpenses={attachableExpenses}
          timeZone={timeZone}
          onClose={() => setSelected(null)}
        />
      ) : null}
    </section>
  );
}

type ProblemReceiptDialogProps = {
  receipt: ProblemReceiptDTO;
  attachableExpenses: AttachableExpenseDTO[];
  timeZone: string;
  onClose: () => void;
};

function ProblemReceiptDialog({
  receipt,
  attachableExpenses,
  timeZone,
  onClose,
}: ProblemReceiptDialogProps) {
  const router = useRouter();
  const [detail, setDetail] = useState<ReceiptDetailDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [expenseId, setExpenseId] = useState("");
  const [isAttaching, setIsAttaching] = useState(false);
  const [isReparsing, setIsReparsing] = useState(false);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [reparseMessage, setReparseMessage] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setIsLoading(true);
      setLoadError(null);
      try {
        const response = await fetch(`/api/receipts/${receipt.id}`, {
          signal: controller.signal,
        });
        if (!response.ok) {
          const error = await parseApiError(response);
          setLoadError(error.message);
          return;
        }
        const payload = (await response.json()) as { data: ReceiptDetailDTO };
        setDetail(payload.data);
      } catch (error) {
        if ((error as Error).name !== "AbortError") {
          setLoadError("Не удалось загрузить чек");
        }
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }

    void load();
    return () => controller.abort();
  }, [receipt.id]);

  async function handleReparse() {
    setIsReparsing(true);
    setAttachError(null);
    setReparseMessage(null);

    try {
      const response = await fetch(`/api/receipts/${receipt.id}/reparse`, {
        method: "POST",
      });

      if (!response.ok) {
        const error = await parseApiError(response);
        setReparseMessage(error.message);
        return;
      }

      const payload = (await response.json()) as {
        data: { outcome: string; reason?: string };
      };

      if (payload.data.outcome === "imported") {
        router.refresh();
        onClose();
        return;
      }

      setReparseMessage(
        payload.data.reason ||
          "Автоматически распознать чек пока не удалось. Его можно привязать вручную ниже.",
      );
      router.refresh();
    } catch {
      setReparseMessage("Не удалось связаться с сервером. Попробуйте ещё раз");
    } finally {
      setIsReparsing(false);
    }
  }

  async function handleAttach(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAttachError(null);
    if (!expenseId) {
      setAttachError("Выберите расход");
      return;
    }

    setIsAttaching(true);
    try {
      const response = await fetch(`/api/receipts/${receipt.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expenseId }),
      });

      if (!response.ok) {
        const error = await parseApiError(response);
        setAttachError(error.message);
        return;
      }

      router.refresh();
      onClose();
    } catch {
      setAttachError("Не удалось связаться с сервером. Попробуйте ещё раз");
    } finally {
      setIsAttaching(false);
    }
  }

  const itemTotal =
    detail?.items.reduce((sum, item) => sum + item.total, 0) ?? null;

  return (
    <Modal
      title="Проверка чека"
      eyebrow={statusLabel(receipt.status)}
      onClose={onClose}
    >
      {isLoading ? (
        <div className="receipt-loading">
          <SpinnerIcon className="spinner" />
          Загружаем чек…
        </div>
      ) : loadError ? (
        <div className="receipt-load-error">
          <p className="form-message form-message-error">{loadError}</p>
        </div>
      ) : detail ? (
        <div className="receipt-dialog">
          <div className="receipt-meta-grid">
            <div>
              <span>Письмо</span>
              <strong>{detail.subject || "Без темы"}</strong>
            </div>
            <div>
              <span>Отправитель</span>
              <strong>{detail.senderEmail || "Неизвестен"}</strong>
            </div>
            <div>
              <span>Получено</span>
              <strong>
                {detail.receivedAt
                  ? formatDateTime(detail.receivedAt, timeZone)
                  : "Неизвестно"}
              </strong>
            </div>
            <div>
              <span>Позиции</span>
              <strong>{detail.itemCount}</strong>
            </div>
          </div>

          {detail.parseError ? (
            <p className="receipt-parse-note">{detail.parseError}</p>
          ) : null}

          {detail.items.length > 0 ? (
            <>
              <div className="receipt-items-head">
                <h3>Позиции в письме</h3>
                {itemTotal ? <strong>{formatMoney(itemTotal)}</strong> : null}
              </div>
              <div className="receipt-table-wrap">
                <table className="receipt-items-table">
                  <thead>
                    <tr>
                      <th>Товар</th>
                      <th>Кол-во</th>
                      <th>Цена</th>
                      <th>Сумма</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.items.map((item) => (
                      <tr key={item.id}>
                        <td>{item.name}</td>
                        <td>{item.quantity}</td>
                        <td>{formatMoney(item.price)}</td>
                        <td>{formatMoney(item.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p className="receipt-no-items">
              Позиции не распознаны — ориентируйтесь на исходный текст письма.
            </p>
          )}

          {detail.fn || detail.fd || detail.fpd ? (
            <dl className="receipt-fiscal">
              {detail.fn ? (
                <div>
                  <dt>ФН</dt>
                  <dd>{detail.fn}</dd>
                </div>
              ) : null}
              {detail.fd ? (
                <div>
                  <dt>ФД</dt>
                  <dd>{detail.fd}</dd>
                </div>
              ) : null}
              {detail.fpd ? (
                <div>
                  <dt>ФПД</dt>
                  <dd>{detail.fpd}</dd>
                </div>
              ) : null}
            </dl>
          ) : null}

          {detail.rawText ? (
            <details className="raw-receipt">
              <summary>Исходный текст письма</summary>
              <pre>{detail.rawText}</pre>
            </details>
          ) : null}

          <div className="reparse-bar">
            <div>
              <strong>Попробовать разобрать заново</strong>
              <p>
                Пригодится, если чек не распознался из-за ошибки парсера. Для
                неподдерживаемых ОФД результат останется на ручную проверку.
              </p>
            </div>
            <button
              type="button"
              className="secondary-button"
              onClick={handleReparse}
              disabled={isReparsing || isAttaching}
            >
              {isReparsing ? (
                <SpinnerIcon className="spinner" />
              ) : (
                <RefreshIcon width={16} height={16} />
              )}
              {isReparsing ? "Разбираем…" : "Переразобрать"}
            </button>
          </div>

          {reparseMessage ? (
            <p className="form-message form-message-error" role="status">
              {reparseMessage}
            </p>
          ) : null}

          <form className="attach-form" onSubmit={handleAttach}>
            <div className="attach-head">
              <h3>Привязать к расходу</h3>
              <p>Выберите запись, к которой относится этот чек.</p>
            </div>

            {attachableExpenses.length > 0 ? (
              <div className="attach-controls">
                <div className="attach-select-column">
                  <label className="field">
                    <span>Расход</span>
                    <select
                      value={expenseId}
                      onChange={(event) => setExpenseId(event.target.value)}
                    >
                      <option value="">Выберите расход…</option>
                      {attachableExpenses.map((expense) => (
                        <option key={expense.id} value={expense.id}>
                          {expense.merchant} · {formatMoney(expense.amount, expense.currency)} ·{" "}
                          {formatDateTime(expense.spentAt, timeZone)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <a
                    href="#quick-add"
                    className="text-link attach-new-expense"
                    onClick={onClose}
                  >
                    Нет подходящего расхода — добавить новый
                  </a>
                </div>
                <button
                  type="submit"
                  className="primary-button"
                  disabled={isAttaching || !expenseId}
                >
                  {isAttaching ? <SpinnerIcon className="spinner" /> : null}
                  {isAttaching ? "Привязываем…" : "Привязать"}
                </button>
              </div>
            ) : (
              <p className="inline-note">
                Нет расходов без чека.{" "}
                <a href="#quick-add" className="text-link" onClick={onClose}>
                  Добавьте расход
                </a>{" "}
                — затем вернитесь сюда.
              </p>
            )}

            {attachError ? (
              <p className="form-message form-message-error" role="alert">
                {attachError}
              </p>
            ) : null}
          </form>
        </div>
      ) : null}
    </Modal>
  );
}
