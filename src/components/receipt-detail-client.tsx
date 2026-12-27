"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import { CheckIcon, RefreshIcon, SpinnerIcon } from "@/components/icons";
import { parseApiError } from "@/lib/api/client";
import { formatDateTime, formatMoney } from "@/lib/format";
import type {
  AttachableExpenseDTO,
  CategoryDTO,
  ReceiptDetailDTO,
  ReceiptItemDTO,
} from "@/types";

type ReceiptDetailClientProps = {
  initialReceipt: ReceiptDetailDTO;
  foodGroups: CategoryDTO[];
  financeCategories: CategoryDTO[];
  attachableExpenses: AttachableExpenseDTO[];
  timeZone: string;
};

type ItemGroup = {
  key: string;
  category: CategoryDTO | null;
  total: number;
  items: ReceiptItemDTO[];
};

function statusLabel(status: ReceiptDetailDTO["status"]): string {
  if (status === "PARSED") return "Чек распознан";
  if (status === "FAILED") return "Ошибка разбора";
  return "Требуется проверка";
}

function sourceLabel(source: ReceiptItemDTO["foodGroupSource"]): string | null {
  if (source === "USER") return "вручную";
  if (source === "AI") return "ИИ";
  if (source === "RULES") return "правила";
  return null;
}

export function ReceiptDetailClient({
  initialReceipt,
  foodGroups,
  financeCategories,
  attachableExpenses,
  timeZone,
}: ReceiptDetailClientProps) {
  const router = useRouter();
  const [receipt, setReceipt] = useState(initialReceipt);
  const [updatingItemId, setUpdatingItemId] = useState<string | null>(null);
  const [isReparsing, setIsReparsing] = useState(false);
  const [isTransferring, setIsTransferring] = useState(false);
  const [isAttaching, setIsAttaching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const defaultFinanceCategory =
    financeCategories.find((category) => category.name === "Еда")?.id ??
    financeCategories[0]?.id ??
    "";
  const [transferCategoryId, setTransferCategoryId] = useState(defaultFinanceCategory);
  const [attachableExpenseId, setAttachableExpenseId] = useState("");

  const groups = useMemo<ItemGroup[]>(() => {
    const map = new Map<string, ItemGroup>();
    for (const item of receipt.items) {
      const key = item.foodGroup?.id ?? "__none__";
      const existing = map.get(key);
      if (existing) {
        existing.items.push(item);
        existing.total += item.total;
      } else {
        map.set(key, {
          key,
          category: item.foodGroup,
          total: item.total,
          items: [item],
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      if (!a.category) return 1;
      if (!b.category) return -1;
      return b.total - a.total;
    });
  }, [receipt.items]);

  async function reloadReceipt() {
    try {
      const response = await fetch(`/api/receipts/${receipt.id}`, {
        cache: "no-store",
      });
      if (!response.ok) return;
      const payload = (await response.json()) as { data: ReceiptDetailDTO };
      setReceipt(payload.data);
    } catch {
      // The server refresh below still updates the page.
    }
  }

  async function handleItemCategory(itemId: string, value: string) {
    setUpdatingItemId(itemId);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch(
        `/api/receipts/${receipt.id}/items/${itemId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ foodGroupId: value || null }),
        },
      );
      if (!response.ok) {
        const apiError = await parseApiError(response);
        setError(apiError.message);
        return;
      }
      const payload = (await response.json()) as { data: ReceiptItemDTO };
      setReceipt((current) => ({
        ...current,
        items: current.items.map((item) =>
          item.id === itemId ? payload.data : item,
        ),
      }));
      setMessage("Категория товара сохранена. Это влияет только на аналитику чеков.");
    } catch {
      setError("Не удалось сохранить категорию товара");
    } finally {
      setUpdatingItemId(null);
    }
  }

  async function handleReparse() {
    setIsReparsing(true);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch(`/api/receipts/${receipt.id}/reparse`, {
        method: "POST",
      });
      if (!response.ok) {
        const apiError = await parseApiError(response);
        setError(apiError.message);
        return;
      }
      const payload = (await response.json()) as {
        data: { outcome: string; reason?: string };
      };
      await reloadReceipt();
      router.refresh();
      if (payload.data.outcome === "imported") {
        setMessage("Чек успешно разобран заново.");
      } else {
        setError(
          payload.data.reason ||
            "Автоматически разобрать чек не удалось. Можно привязать его вручную.",
        );
      }
    } catch {
      setError("Не удалось связаться с сервером");
    } finally {
      setIsReparsing(false);
    }
  }

  async function handleTransfer() {
    setIsTransferring(true);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch(`/api/receipts/${receipt.id}/transfer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(transferCategoryId ? { categoryId: transferCategoryId } : {}),
        }),
      });
      if (!response.ok) {
        const apiError = await parseApiError(response);
        setError(apiError.message);
        return;
      }
      await reloadReceipt();
      router.refresh();
      setMessage(
        "Сумма чека перенесена в финансы отдельной операцией. Чек остался в разделе «Чеки».",
      );
    } catch {
      setError("Не удалось перенести чек в финансы");
    } finally {
      setIsTransferring(false);
    }
  }

  async function handleAttach() {
    if (!attachableExpenseId) {
      setError("Выберите операцию");
      return;
    }
    setIsAttaching(true);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch(`/api/receipts/${receipt.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expenseId: attachableExpenseId }),
      });
      if (!response.ok) {
        const apiError = await parseApiError(response);
        setError(apiError.message);
        return;
      }
      await reloadReceipt();
      router.refresh();
      setMessage("Чек привязан к выбранной операции. Сумма операции не изменялась.");
    } catch {
      setError("Не удалось привязать чек");
    } finally {
      setIsAttaching(false);
    }
  }

  const dateValue = receipt.spentAt ?? receipt.receivedAt;

  return (
    <div className="receipt-detail">
      <header className="page-heading-row receipt-detail-heading">
        <div>
          <Link href="/receipts" className="back-link">
            ← К списку чеков
          </Link>
          <p className="eyebrow">{statusLabel(receipt.status)}</p>
          <h1 className="page-title">
            {receipt.merchant || receipt.subject || "Чек"}
          </h1>
          <p className="page-subtitle">
            {dateValue ? formatDateTime(dateValue, timeZone) : "Дата не распознана"}
            {receipt.itemCount > 0 ? ` · ${receipt.itemCount} позиций` : ""}
          </p>
        </div>
        <div className="receipt-detail-total">
          <span>Итог чека</span>
          <strong>
            {receipt.total !== null
              ? formatMoney(receipt.total, receipt.currency)
              : "Не распознан"}
          </strong>
        </div>
      </header>

      {receipt.parseError ? (
        <p className="panel receipt-parse-note" role="status">
          {receipt.parseError}
        </p>
      ) : null}

      <div className="receipt-detail-meta panel">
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
      </div>

      {error ? (
        <p className="form-message form-message-error" role="alert">
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="form-message form-message-success" role="status">
          <CheckIcon width={17} height={17} />
          {message}
        </p>
      ) : null}

      <section className="panel receipt-items-panel" aria-labelledby="receipt-items-title">
        <div className="chart-head">
          <div>
            <p className="eyebrow">Состав покупки</p>
            <h2 id="receipt-items-title">Товары по категориям</h2>
            <p className="chart-subtitle">
              Категории можно исправить вручную — это изменит только аналитику чеков.
            </p>
          </div>
        </div>

        {groups.length === 0 ? (
          <div className="empty-state receipt-empty">
            <h3>Позиции не распознаны</h3>
            <p>Попробуйте переразобрать чек или проверьте исходный текст письма ниже.</p>
          </div>
        ) : (
          <div className="receipt-groups">
            {groups.map((group) => (
              <section key={group.key} className="receipt-group">
                <header className="receipt-group-head">
                  <span
                    className="receipt-group-icon"
                    aria-hidden="true"
                    style={{
                      backgroundColor: group.category
                        ? `${group.category.color}22`
                        : "var(--surface-soft)",
                    }}
                  >
                    {group.category?.icon ?? "❔"}
                  </span>
                  <h3>{group.category?.name ?? "Без категории"}</h3>
                  <strong>{formatMoney(group.total, receipt.currency)}</strong>
                </header>

                <ul className="receipt-group-list">
                  {group.items.map((item) => (
                    <li key={item.id} className="receipt-group-item">
                      <div className="receipt-item-copy">
                        <strong>{item.name}</strong>
                        <span>
                          {item.quantity} × {formatMoney(item.price, receipt.currency)}
                          {sourceLabel(item.foodGroupSource)
                            ? ` · ${sourceLabel(item.foodGroupSource)}`
                            : ""}
                        </span>
                      </div>
                      <strong className="receipt-item-total">
                        {formatMoney(item.total, receipt.currency)}
                      </strong>
                      <label className="receipt-item-category">
                        <span className="sr-only">Категория товара {item.name}</span>
                        <select
                          value={item.foodGroup?.id ?? ""}
                          onChange={(event) =>
                            void handleItemCategory(item.id, event.target.value)
                          }
                          disabled={updatingItemId === item.id}
                        >
                          <option value="">Без категории</option>
                          {foodGroups.map((foodGroup) => (
                            <option key={foodGroup.id} value={foodGroup.id}>
                              {foodGroup.icon} {foodGroup.name}
                            </option>
                          ))}
                        </select>
                        {updatingItemId === item.id ? (
                          <SpinnerIcon className="spinner" width={14} height={14} />
                        ) : null}
                      </label>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </section>

      <div className="receipt-actions-grid">
        <section className="panel receipt-action-panel" aria-labelledby="transfer-title">
          <p className="eyebrow">Изоляция данных</p>
          <h2 id="transfer-title">Перенести в финансы</h2>
          <p>
            Чек не влияет на финансовую статистику автоматически. Перенос создаст
            отдельную операцию расхода только по вашему подтверждению.
          </p>

          {receipt.transferredToFinance ? (
            <div className="receipt-transferred">
              <span className="success-pill">
                <CheckIcon width={15} height={15} />
                Чек связан с финансовой операцией
              </span>
              <Link href="/" className="secondary-button">
                Открыть финансы
              </Link>
            </div>
          ) : receipt.total === null || receipt.total <= 0 ? (
            <p className="inline-note">
              Сначала нужно распознать итоговую сумму чека.
            </p>
          ) : (
            <div className="receipt-transfer-form">
              <label className="field">
                <span>Категория расхода</span>
                <select
                  value={transferCategoryId}
                  onChange={(event) => setTransferCategoryId(event.target.value)}
                >
                  {financeCategories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.icon} {category.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="primary-button"
                onClick={handleTransfer}
                disabled={isTransferring}
              >
                {isTransferring ? <SpinnerIcon className="spinner" /> : null}
                {isTransferring ? "Переносим…" : "Перенести в финансы"}
              </button>
            </div>
          )}
        </section>

        <section className="panel receipt-action-panel" aria-labelledby="reparse-title">
          <p className="eyebrow">Разбор письма</p>
          <h2 id="reparse-title">Переразобрать чек</h2>
          <p>
            Повторный запуск парсера по сохранённому тексту письма. Полезно для
            проблемных чеков и после обновления парсера.
          </p>
          <button
            type="button"
            className="secondary-button"
            onClick={handleReparse}
            disabled={isReparsing || receipt.transferredToFinance}
          >
            {isReparsing ? (
              <SpinnerIcon className="spinner" />
            ) : (
              <RefreshIcon width={16} height={16} />
            )}
            {isReparsing ? "Разбираем…" : "Переразобрать"}
          </button>

          {!receipt.transferredToFinance && attachableExpenses.length > 0 ? (
            <details className="receipt-attach-existing">
              <summary>Привязать к существующей операции</summary>
              <p>
                Привязка не меняет сумму и категорию финансовой операции.
              </p>
              <div className="receipt-attach-row">
                <select
                  value={attachableExpenseId}
                  onChange={(event) => setAttachableExpenseId(event.target.value)}
                >
                  <option value="">Выберите операцию…</option>
                  {attachableExpenses.map((expense) => (
                    <option key={expense.id} value={expense.id}>
                      {expense.merchant || "Операция"} ·{" "}
                      {formatMoney(expense.amount, expense.currency)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={handleAttach}
                  disabled={isAttaching || !attachableExpenseId}
                >
                  {isAttaching ? "Привязываем…" : "Привязать"}
                </button>
              </div>
            </details>
          ) : null}
        </section>
      </div>

      {receipt.fn || receipt.fd || receipt.fpd ? (
        <dl className="panel receipt-detail-meta receipt-fiscal">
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
        <details className="panel raw-receipt">
          <summary>Исходный текст письма</summary>
          <pre>{receipt.rawText}</pre>
        </details>
      ) : null}
    </div>
  );
}
