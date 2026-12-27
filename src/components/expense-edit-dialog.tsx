"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { SpinnerIcon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { firstFieldError, parseApiError } from "@/lib/api/client";
import { dateTimeLocalInTimeZoneToISO } from "@/lib/dates";
import { toDateTimeLocalValue } from "@/lib/format";
import { formatAmountInput, kopecksToRublesInput, parseRublesToKopecks } from "@/lib/money";
import type { CategoryDTO, ExpenseDTO, TransactionType } from "@/types";

type ExpenseEditDialogProps = {
  expense: ExpenseDTO;
  categories: CategoryDTO[];
  timeZone: string;
  onClose: () => void;
};

export function ExpenseEditDialog({
  expense,
  categories,
  timeZone,
  onClose,
}: ExpenseEditDialogProps) {
  const router = useRouter();
  const [type, setType] = useState<TransactionType>(expense.type);
  const [amount, setAmount] = useState(kopecksToRublesInput(expense.amount));
  const [categoryId, setCategoryId] = useState(expense.categoryId);
  const [merchant, setMerchant] = useState(expense.merchant ?? "");
  const [note, setNote] = useState(expense.note ?? "");
  const [spentAt, setSpentAt] = useState(() =>
    toDateTimeLocalValue(expense.spentAt, timeZone),
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const nextErrors: Record<string, string[]> = {};
    const kopecks = parseRublesToKopecks(amount);
    if (!kopecks) nextErrors.amount = ["Укажите корректную сумму больше нуля"];
    if (!categoryId) nextErrors.categoryId = ["Выберите категорию"];

    const isoSpentAt = dateTimeLocalInTimeZoneToISO(spentAt, timeZone);
    if (!isoSpentAt) nextErrors.spentAt = ["Укажите корректные дату и время"];

    if (Object.keys(nextErrors).length > 0 || !kopecks || !isoSpentAt) {
      setFieldErrors(nextErrors);
      setError("Проверьте заполненные поля");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch(`/api/expenses/${expense.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: kopecks,
          merchant: merchant.trim() || null,
          note: note.trim() || null,
          spentAt: isoSpentAt,
          type,
          ...(categoryId !== expense.categoryId ? { categoryId } : {}),
        }),
      });

      if (!response.ok) {
        const apiError = await parseApiError(response);
        setFieldErrors(apiError.fields);
        setError(apiError.message);
        return;
      }

      router.refresh();
      onClose();
    } catch {
      setError("Не удалось связаться с сервером. Проверьте подключение");
    } finally {
      setIsSubmitting(false);
    }
  }

  const amountError = firstFieldError(fieldErrors, "amount");
  const spentAtError = firstFieldError(fieldErrors, "spentAt");
  const categoryError = firstFieldError(fieldErrors, "categoryId");
  const isIncome = type === "INCOME";

  return (
    <Modal title="Редактировать операцию" eyebrow="Запись" onClose={onClose}>
      <form className="modal-form" onSubmit={handleSubmit} noValidate>
        <div className="type-switch type-switch-modal" role="group" aria-label="Тип операции">
          <button
            type="button"
            className={`type-switch-button${!isIncome ? " is-active" : ""}`}
            onClick={() => setType("EXPENSE")}
            aria-pressed={!isIncome}
          >
            Расход
          </button>
          <button
            type="button"
            className={`type-switch-button${isIncome ? " is-active" : ""}`}
            onClick={() => setType("INCOME")}
            aria-pressed={isIncome}
          >
            Доход
          </button>
        </div>

        <div className="modal-form-grid">
          <label className="field">
            <span>Сумма, ₽</span>
            <input
              value={amount}
              onChange={(event) => setAmount(formatAmountInput(event.target.value))}
              inputMode="decimal"
              autoComplete="off"
              aria-invalid={Boolean(amountError)}
            />
            {amountError ? <small className="field-error">{amountError}</small> : null}
          </label>

          <label className="field">
            <span>Категория</span>
            <select
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
              aria-invalid={Boolean(categoryError)}
            >
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.icon} {category.name}
                </option>
              ))}
            </select>
            {categoryError ? <small className="field-error">{categoryError}</small> : null}
            {categoryId === expense.categoryId &&
            (expense.categorySource === "AI" ||
              expense.categorySource === "PENDING" ||
              expense.categorySource === "FALLBACK") ? (
              <small className="field-hint">
                {expense.categorySource === "AI"
                  ? "Категорию подобрал ИИ. Если не менять её здесь, она останется автоматической."
                  : expense.categorySource === "PENDING"
                    ? "ИИ ещё подбирает категорию — можно оставить автоматически."
                    : "Категория подобрана правилами. Ручное изменение закрепит выбор."}
              </small>
            ) : null}
          </label>

          <label className="field field-wide">
            <span>
              {isIncome ? "Источник" : "Где"} <em>необязательно</em>
            </span>
            <input
              value={merchant}
              onChange={(event) => setMerchant(event.target.value)}
              maxLength={120}
              autoComplete="off"
            />
          </label>

          <label className="field field-wide">
            <span>Когда</span>
            <input
              type="datetime-local"
              value={spentAt}
              onChange={(event) => setSpentAt(event.target.value)}
              aria-invalid={Boolean(spentAtError)}
            />
            {spentAtError ? <small className="field-error">{spentAtError}</small> : null}
          </label>

          <label className="field field-wide">
            <span>
              Комментарий <em>необязательно</em>
            </span>
            <textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={500}
              rows={3}
            />
          </label>
        </div>

        {error ? (
          <p className="form-message form-message-error" role="alert">
            {error}
          </p>
        ) : null}

        <div className="modal-actions">
          <button type="button" className="secondary-button" onClick={onClose}>
            Отмена
          </button>
          <button
            type="submit"
            className="primary-button"
            disabled={isSubmitting || categories.length === 0}
          >
            {isSubmitting ? <SpinnerIcon className="spinner" /> : null}
            {isSubmitting ? "Сохраняем…" : "Сохранить"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
