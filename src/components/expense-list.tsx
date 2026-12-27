"use client";

import { useMemo, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";

import { ExpenseEditDialog } from "@/components/expense-edit-dialog";
import { ExpenseReceiptDialog } from "@/components/expense-receipt-dialog";
import {
  PencilIcon,
  ReceiptIcon,
  SpinnerIcon,
  TrashIcon,
  WalletIcon,
} from "@/components/icons";
import { Modal } from "@/components/modal";
import { parseApiError } from "@/lib/api/client";
import { getZonedDateOnly, toDateOnlyString } from "@/lib/dates";
import { formatDayLabel, formatMoney, formatTime } from "@/lib/format";
import type { CategoryDTO, ExpenseDTO } from "@/types";

type ExpenseListProps = {
  expenses: ExpenseDTO[];
  categories: CategoryDTO[];
  timeZone: string;
  periodOperationCount: number;
};

type ExpenseGroup = {
  key: string;
  label: string;
  net: number;
  items: ExpenseDTO[];
};

function displayName(expense: ExpenseDTO): string {
  return (
    expense.merchant ||
    expense.note ||
    (expense.type === "INCOME" ? "Доход" : "Расход")
  );
}

function signedMoney(amount: number, currency: string): string {
  if (amount === 0) return formatMoney(0, currency);
  return `${amount > 0 ? "+" : "−"}${formatMoney(Math.abs(amount), currency)}`;
}

export function ExpenseList({
  expenses,
  categories,
  timeZone,
  periodOperationCount,
}: ExpenseListProps) {
  const router = useRouter();
  const [editing, setEditing] = useState<ExpenseDTO | null>(null);
  const [receiptExpense, setReceiptExpense] = useState<ExpenseDTO | null>(null);
  const [deleting, setDeleting] = useState<ExpenseDTO | null>(null);
  const [deletePending, setDeletePending] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const groups = useMemo(() => {
    const grouped = new Map<string, ExpenseGroup>();

    for (const expense of expenses) {
      const key = toDateOnlyString(getZonedDateOnly(new Date(expense.spentAt), timeZone));
      const signed = expense.type === "INCOME" ? expense.amount : -expense.amount;
      const group = grouped.get(key);
      if (group) {
        group.items.push(expense);
        group.net += signed;
      } else {
        grouped.set(key, {
          key,
          label: formatDayLabel(expense.spentAt, timeZone),
          net: signed,
          items: [expense],
        });
      }
    }

    return Array.from(grouped.values());
  }, [expenses, timeZone]);

  async function handleDelete() {
    if (!deleting) return;
    setDeletePending(true);
    setDeleteError(null);

    try {
      const response = await fetch(`/api/expenses/${deleting.id}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        const apiError = await parseApiError(response);
        setDeleteError(apiError.message);
        return;
      }

      setDeleting(null);
      router.refresh();
    } catch {
      setDeleteError("Не удалось связаться с сервером. Проверьте подключение");
    } finally {
      setDeletePending(false);
    }
  }

  if (expenses.length === 0) {
    return (
      <div className="empty-state">
        <span className="empty-icon" aria-hidden="true">
          <WalletIcon width={30} height={30} />
        </span>
        <h3>Здесь пока тихо</h3>
        <p>
          Добавьте первую операцию за этот период или измените фильтр, чтобы увидеть
          больше записей.
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="day-groups">
        {groups.map((group) => (
          <section key={group.key} className="day-group" aria-label={group.label}>
            <div className="day-heading">
              <h3>{group.label}</h3>
              <span className={group.net >= 0 ? "day-total-positive" : undefined}>
                {signedMoney(group.net, "RUB")}
              </span>
            </div>

            <ul className="expense-list">
              {group.items.map((expense) => {
                const name = displayName(expense);
                const isIncome = expense.type === "INCOME";
                return (
                  <li key={expense.id} className="expense-row">
                    <span
                      className="expense-avatar"
                      style={
                        {
                          "--category-color": expense.category.color,
                        } as CSSProperties
                      }
                      aria-hidden="true"
                    >
                      {expense.category.icon}
                    </span>

                    <div className="expense-copy">
                      <div className="expense-title-line">
                        {expense.receipt ? (
                          <button
                            type="button"
                            className="expense-merchant-button"
                            onClick={() => setReceiptExpense(expense)}
                            aria-label={`Открыть чек: ${name}`}
                          >
                            {name}
                          </button>
                        ) : (
                          <h4>{name}</h4>
                        )}
                        {isIncome ? (
                          <span className="type-badge type-badge-income">Доход</span>
                        ) : null}
                        {expense.receipt ? (
                          <button
                            type="button"
                            className="receipt-badge"
                            onClick={() => setReceiptExpense(expense)}
                            aria-label={`Чек, позиций: ${expense.receipt.itemCount}`}
                            title="Привязанный чек"
                          >
                            <ReceiptIcon width={12} height={12} />
                            Чек
                          </button>
                        ) : null}
                      </div>
                      <p>
                        <span
                          className="expense-category"
                          title={expense.aiReason ?? undefined}
                        >
                          <span
                            className="category-dot"
                            style={{ backgroundColor: expense.category.color }}
                          />
                          {expense.category.name}
                          {expense.categorySource === "AI" ? (
                            <span className="ai-badge">ИИ</span>
                          ) : null}
                          {expense.categorySource === "PENDING" ? (
                            <span className="ai-badge ai-badge-pending">
                              ИИ подбирает
                            </span>
                          ) : null}
                          {expense.categorySource === "FALLBACK" &&
                          expense.aiReason?.includes("не уверен") ? (
                            <span className="ai-badge ai-badge-pending">
                              Выберите категорию
                            </span>
                          ) : null}
                        </span>
                        <span className="meta-separator" aria-hidden="true">
                          ·
                        </span>
                        <time dateTime={expense.spentAt}>
                          {formatTime(expense.spentAt, timeZone)}
                        </time>
                        {expense.note && expense.note !== name ? (
                          <>
                            <span className="meta-separator" aria-hidden="true">
                              ·
                            </span>
                            <span className="expense-note">{expense.note}</span>
                          </>
                        ) : null}
                      </p>
                    </div>

                    <span
                      className={`expense-amount${
                        isIncome ? " expense-amount-income" : ""
                      }`}
                    >
                      {isIncome ? "+" : "−"}
                      {formatMoney(expense.amount, expense.currency)}
                    </span>

                    <div className="expense-actions">
                      <button
                        type="button"
                        className="icon-button"
                        onClick={() => setEditing(expense)}
                        aria-label={`Редактировать операцию: ${name}`}
                        title="Редактировать"
                      >
                        <PencilIcon />
                      </button>
                      <button
                        type="button"
                        className="icon-button icon-button-danger"
                        onClick={() => {
                          setDeleteError(null);
                          setDeleting(expense);
                        }}
                        aria-label={`Удалить операцию: ${name}`}
                        title="Удалить"
                      >
                        <TrashIcon />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>

      <div className="list-footer">
        {periodOperationCount > expenses.length
          ? `Показаны последние ${expenses.length} из ${periodOperationCount} операций`
          : `Всего операций за период: ${periodOperationCount}`}
      </div>

      {editing ? (
        <ExpenseEditDialog
          expense={editing}
          categories={categories}
          timeZone={timeZone}
          onClose={() => setEditing(null)}
        />
      ) : null}

      {receiptExpense ? (
        <ExpenseReceiptDialog
          expense={receiptExpense}
          timeZone={timeZone}
          onClose={() => setReceiptExpense(null)}
        />
      ) : null}

      {deleting ? (
        <Modal
          title="Удалить операцию?"
          eyebrow="Подтверждение"
          size="small"
          onClose={() => {
            if (!deletePending) setDeleting(null);
          }}
        >
          <div className="confirm-content">
            <p>
              Запись «{displayName(deleting)}» на сумму{" "}
              <strong>{formatMoney(deleting.amount, deleting.currency)}</strong> будет
              удалена без возможности восстановления. Привязанный чек останется в
              разделе «Чеки».
            </p>
            {deleteError ? (
              <p className="form-message form-message-error" role="alert">
                {deleteError}
              </p>
            ) : null}
            <div className="modal-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() => setDeleting(null)}
                disabled={deletePending}
              >
                Отмена
              </button>
              <button
                type="button"
                className="danger-button"
                onClick={handleDelete}
                disabled={deletePending}
              >
                {deletePending ? <SpinnerIcon className="spinner" /> : null}
                {deletePending ? "Удаляем…" : "Удалить"}
              </button>
            </div>
          </div>
        </Modal>
      ) : null}
    </>
  );
}
