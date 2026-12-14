"use client";

import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { PlusIcon, SpinnerIcon } from "@/components/icons";
import { parseApiError, firstFieldError } from "@/lib/api/client";
import { dateTimeLocalInTimeZoneToISO } from "@/lib/dates";
import { toDateTimeLocalValue } from "@/lib/format";
import { formatAmountInput, parseRublesToKopecks } from "@/lib/money";
import type { CategoryDTO } from "@/types";

type QuickAddFormProps = {
  categories: CategoryDTO[];
  timeZone: string;
  defaultSpentAt: string;
};

export function QuickAddForm({
  categories,
  timeZone,
  defaultSpentAt,
}: QuickAddFormProps) {
  const router = useRouter();
  const amountRef = useRef<HTMLInputElement>(null);
  const [amount, setAmount] = useState("");
  // Empty means "let the background classifier decide".
  const [categoryId, setCategoryId] = useState("");
  const [merchant, setMerchant] = useState("");
  const [note, setNote] = useState("");
  const [spentAt, setSpentAt] = useState(() =>
    toDateTimeLocalValue(defaultSpentAt, timeZone),
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (!success) return;
    const timer = window.setTimeout(() => setSuccess(false), 3500);
    return () => window.clearTimeout(timer);
  }, [success]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(false);

    const nextErrors: Record<string, string[]> = {};
    const kopecks = parseRublesToKopecks(amount);
    if (!kopecks) nextErrors.amount = ["Укажите корректную сумму больше нуля"];
    if (!merchant.trim()) nextErrors.merchant = ["Укажите место траты"];

    const isoSpentAt = dateTimeLocalInTimeZoneToISO(spentAt, timeZone);
    if (!isoSpentAt) nextErrors.spentAt = ["Укажите корректные дату и время"];

    if (Object.keys(nextErrors).length > 0 || !kopecks || !isoSpentAt) {
      setFieldErrors(nextErrors);
      setError("Проверьте выделенные поля");
      return;
    }

    setIsSubmitting(true);
    setFieldErrors({});

    try {
      const response = await fetch("/api/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: kopecks,
          currency: "RUB",
          merchant: merchant.trim(),
          note: note.trim() || null,
          spentAt: isoSpentAt,
          ...(categoryId ? { categoryId } : {}),
        }),
      });

      if (!response.ok) {
        const apiError = await parseApiError(response);
        setFieldErrors(apiError.fields);
        setError(apiError.message);
        return;
      }

      setAmount("");
      setMerchant("");
      setNote("");
      setSpentAt(toDateTimeLocalValue(new Date().toISOString(), timeZone));
      setSuccess(true);
      router.refresh();
      amountRef.current?.focus();
    } catch {
      setError("Не удалось связаться с сервером. Проверьте подключение");
    } finally {
      setIsSubmitting(false);
    }
  }

  const amountError = firstFieldError(fieldErrors, "amount");
  const merchantError = firstFieldError(fieldErrors, "merchant");
  const spentAtError = firstFieldError(fieldErrors, "spentAt");

  return (
    <form id="quick-add" className="panel quick-add" onSubmit={handleSubmit} noValidate>
      <div className="panel-heading">
        <div>
          <h2>Новый расход</h2>
        </div>
      </div>

      <div className={`amount-box${amountError ? " has-error" : ""}`}>
        <label htmlFor="expense-amount" className="amount-label">
          Сумма
        </label>
        <div className="amount-row">
          <input
            ref={amountRef}
            id="expense-amount"
            name="amount"
            value={amount}
            onChange={(event) => setAmount(formatAmountInput(event.target.value))}
            placeholder="0"
            inputMode="decimal"
            autoComplete="off"
            aria-invalid={Boolean(amountError)}
            aria-describedby={amountError ? "amount-error" : undefined}
          />
          <span className="currency-mark" aria-hidden="true">
            ₽
          </span>
        </div>
        {amountError ? (
          <p className="field-error" id="amount-error">
            {amountError}
          </p>
        ) : null}
      </div>

      <fieldset className="category-picker">
        <legend>Категория</legend>
        <div className="category-chips">
          <label
            className={`category-chip category-chip-auto${
              categoryId === "" ? " is-selected" : ""
            }`}
            style={{ "--chip-color": "#8A6BBE" } as CSSProperties}
            title="Категорию подберёт нейросеть в фоне"
          >
            <input
              type="radio"
              name="categoryId"
              value=""
              checked={categoryId === ""}
              onChange={() => setCategoryId("")}
            />
            <span className="chip-icon" aria-hidden="true">
              ✦
            </span>
            <span>Определить автоматически</span>
          </label>
          {categories.map((category) => (
            <label
              key={category.id}
              className={`category-chip${
                categoryId === category.id ? " is-selected" : ""
              }`}
              style={{ "--chip-color": category.color } as CSSProperties}
            >
              <input
                type="radio"
                name="categoryId"
                value={category.id}
                checked={categoryId === category.id}
                onChange={() => setCategoryId(category.id)}
              />
              <span className="chip-icon" aria-hidden="true">
                {category.icon}
              </span>
              <span>{category.name}</span>
            </label>
          ))}
        </div>
        <p className="category-picker-hint">
          {categoryId
            ? "Категория сохранена вручную — ИИ не будет её менять."
            : "Если не выбирать, ИИ подберёт категорию и разделы еды в фоне."}
        </p>
      </fieldset>

      <div className="quick-fields">
        <label className="field">
          <span>Где</span>
          <input
            value={merchant}
            onChange={(event) => setMerchant(event.target.value)}
            placeholder="Пятёрочка, кофейня у дома…"
            maxLength={120}
            autoComplete="off"
            aria-invalid={Boolean(merchantError)}
          />
          {merchantError ? <small className="field-error">{merchantError}</small> : null}
        </label>

        <label className="field">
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
          <input
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Например, обед с коллегами"
            maxLength={500}
            autoComplete="off"
          />
        </label>
      </div>

      {error ? (
        <p className="form-message form-message-error" role="alert">
          {error}
        </p>
      ) : null}
      {success ? (
        <p className="form-message form-message-success" role="status">
          {categoryId
            ? "Расход добавлен. Хорошего дня!"
            : "Расход добавлен. ИИ подберёт категорию в фоне — страница обновится сама."}
        </p>
      ) : null}

      <button
        type="submit"
        className="primary-button quick-submit"
        disabled={isSubmitting}
      >
        {isSubmitting ? (
          <SpinnerIcon className="spinner" />
        ) : (
          <PlusIcon width={19} height={19} />
        )}
        {isSubmitting ? "Сохраняем…" : "Добавить расход"}
      </button>
    </form>
  );
}
