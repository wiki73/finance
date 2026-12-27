"use client";

import { useEffect, useState, type CSSProperties } from "react";

import { SpinnerIcon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { parseApiError } from "@/lib/api/client";
import { formatDateTime, formatMoney } from "@/lib/format";
import type { ExpenseDTO, ExpenseDetailDTO } from "@/types";

type ExpenseReceiptDialogProps = {
  expense: ExpenseDTO;
  timeZone: string;
  onClose: () => void;
};

export function ExpenseReceiptDialog({
  expense,
  timeZone,
  onClose,
}: ExpenseReceiptDialogProps) {
  const [detail, setDetail] = useState<ExpenseDetailDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const response = await fetch(`/api/expenses/${expense.id}`, {
          signal: controller.signal,
        });
        if (!response.ok) {
          const apiError = await parseApiError(response);
          setError(apiError.message);
          return;
        }
        const payload = (await response.json()) as { data: ExpenseDetailDTO };
        setDetail(payload.data);
      } catch (loadError) {
        if ((loadError as Error).name !== "AbortError") {
          setError("Не удалось загрузить детали чека");
        }
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }

    void load();
    return () => controller.abort();
  }, [expense.id]);

  const receipt = detail?.receipt ?? null;
  const itemTotal =
    receipt?.items.reduce((sum, item) => sum + item.total, 0) ?? null;

  return (
    <Modal
      title={expense.merchant || "Чек из почты"}
      eyebrow="Привязанный чек"
      onClose={onClose}
    >
      {isLoading ? (
        <div className="receipt-loading">
          <SpinnerIcon className="spinner" />
          Загружаем позиции чека…
        </div>
      ) : error ? (
        <div className="receipt-load-error">
          <p className="form-message form-message-error">{error}</p>
        </div>
      ) : detail && receipt ? (
        <div className="receipt-dialog">
          <div className="receipt-hero">
            <div>
              <p className="eyebrow">Итоговая сумма</p>
              <strong className="receipt-hero-total">
                {formatMoney(receipt.total ?? detail.amount, receipt.currency)}
              </strong>
            </div>
            <div className="receipt-hero-meta">
              <span>{formatDateTime(detail.spentAt, timeZone)}</span>
              <span>{detail.category.icon} {detail.category.name}</span>
              {detail.categorySource === "AI" ? <span>✦ ИИ</span> : null}
              <span>Позиций: {receipt.itemCount}</span>
            </div>
          </div>

          <div className="receipt-meta-grid">
            <div>
              <span>Магазин</span>
              <strong>{receipt.merchant || "Не указан"}</strong>
            </div>
            <div>
              <span>Письмо</span>
              <strong>{receipt.subject || "Без темы"}</strong>
            </div>
            <div>
              <span>Отправитель</span>
              <strong>{receipt.senderEmail || "Неизвестен"}</strong>
            </div>
            <div>
              <span>Получено</span>
              <strong>
                {receipt.receivedAt
                  ? formatDateTime(receipt.receivedAt, timeZone)
                  : "Неизвестно"}
              </strong>
            </div>
            <div>
              <span>Распознано</span>
              <strong>
                {receipt.parsedAt
                  ? formatDateTime(receipt.parsedAt, timeZone)
                  : "—"}
              </strong>
            </div>
          </div>

          <div className="receipt-items-head">
            <h3>Купленные товары</h3>
            {itemTotal !== null ? <strong>{formatMoney(itemTotal)}</strong> : null}
          </div>

          {receipt.items.length > 0 ? (
            <div className="receipt-table-wrap">
              <table className="receipt-items-table">
                <thead>
                  <tr>
                    <th>Товар</th>
                    <th>Раздел</th>
                    <th>Кол-во</th>
                    <th>Цена</th>
                    <th>Сумма</th>
                  </tr>
                </thead>
                <tbody>
                  {receipt.items.map((item) => (
                    <tr key={item.id}>
                      <td>{item.name}</td>
                      <td>
                        {item.foodGroup ? (
                          <span
                            className="food-group-badge"
                            style={
                              {
                                "--food-color": item.foodGroup.color,
                              } as CSSProperties
                            }
                            title="Раздел еды"
                          >
                            <span aria-hidden="true">{item.foodGroup.icon}</span>
                            {item.foodGroup.name}
                          </span>
                        ) : (
                          <span className="muted-dash">—</span>
                        )}
                      </td>
                      <td>{item.quantity}</td>
                      <td>{formatMoney(item.price)}</td>
                      <td>{formatMoney(item.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="receipt-no-items">Позиции в чеке не найдены.</p>
          )}

          {receipt.fn || receipt.fd || receipt.fpd ? (
            <dl className="receipt-fiscal">
              {receipt.fn ? (
                <div>
                  <dt>ФН</dt>
                  <dd>{receipt.fn}</dd>
                </div>
              ) : null}
              {receipt.fd ? (
                <div>
                  <dt>ФД</dt>
                  <dd>{receipt.fd}</dd>
                </div>
              ) : null}
              {receipt.fpd ? (
                <div>
                  <dt>ФПД</dt>
                  <dd>{receipt.fpd}</dd>
                </div>
              ) : null}
            </dl>
          ) : null}

          {receipt.rawText ? (
            <details className="raw-receipt">
              <summary>Исходный текст письма</summary>
              <pre>{receipt.rawText}</pre>
            </details>
          ) : null}

          <div className="modal-actions">
            <button type="button" className="secondary-button" onClick={onClose}>
              Закрыть
            </button>
          </div>
        </div>
      ) : (
        <div className="receipt-load-error">
          <p className="receipt-no-items">У этого расхода нет привязанного чека.</p>
        </div>
      )}
    </Modal>
  );
}
