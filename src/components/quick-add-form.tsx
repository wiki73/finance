"use client";

import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { CheckIcon, PlusIcon, SpinnerIcon } from "@/components/icons";
import { parseApiError, firstFieldError } from "@/lib/api/client";
import { dateTimeLocalInTimeZoneToISO } from "@/lib/dates";
import { toDateTimeLocalValue } from "@/lib/format";
import { formatAmountInput, parseRublesToKopecks } from "@/lib/money";
import type { CategoryDTO, TransactionType } from "@/types";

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
  const suggestionRequestRef = useRef(0);
  const [type, setType] = useState<TransactionType>("EXPENSE");
  const [amount, setAmount] = useState("");
  // Empty means "let the background classifier decide".
  const [categoryId, setCategoryId] = useState("");
  const [categoryTouched, setCategoryTouched] = useState(false);
  const [suggestedCategory, setSuggestedCategory] = useState<CategoryDTO | null>(null);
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

  // Cheap local suggestion: keyword rules on the server, no LLM call. It only
  // pre-selects a category while the user has not chosen one manually.
  useEffect(() => {
    if (type !== "EXPENSE" || categoryTouched) return;
    const merchantText = merchant.trim();
    const noteText = note.trim();
    if (!merchantText && !noteText) {
      setSuggestedCategory(null);
      setCategoryId("");
      return;
    }

    const requestId = ++suggestionRequestRef.current;
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/categories/suggest", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            merchant: merchantText || null,
            note: noteText || null,
          }),
        });
        if (!response.ok || requestId !== suggestionRequestRef.current) return;
        const payload = (await response.json()) as {
          data: { category: CategoryDTO } | null;
        };
        const suggestion = payload.data?.category ?? null;
        setSuggestedCategory(suggestion);
        setCategoryId(suggestion?.id ?? "");
      } catch {
        // Suggestions are optional; the form still works without them.
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [merchant, note, type, categoryTouched]);

  function chooseCategory(nextId: string) {
    setCategoryTouched(true);
    setSuggestedCategory(null);
    setCategoryId(nextId);
  }

  function selectType(nextType: TransactionType) {
    setType(nextType);
    setCategoryTouched(false);
    setSuggestedCategory(null);
    setCategoryId("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(false);

    const nextErrors: Record<string, string[]> = {};
    const kopecks = parseRublesToKopecks(amount);
    if (!kopecks) nextErrors.amount = ["Укажите корректную сумму больше нуля"];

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
          merchant: merchant.trim() || null,
          note: note.trim() || null,
          spentAt: isoSpentAt,
          type,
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
      setCategoryId("");
      setCategoryTouched(false);
      setSuggestedCategory(null);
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
  const spentAtError = firstFieldError(fieldErrors, "spentAt");
  const isIncome = type === "INCOME";

  return (
    <form
      id="quick-add"
      className={`panel quick-add${success ? " is-success" : ""}`}
      onSubmit={handleSubmit}
      noValidate
    >
      <div className="panel-heading">
        <div>
          <p className="eyebrow">Быстрая запись</p>
          <h2>{isIncome ? "Новый доход" : "Новый расход"}</h2>
        </div>
        <div className="type-switch" role="group" aria-label="Тип операции">
          <button
            type="button"
            className={`type-switch-button${!isIncome ? " is-active" : ""}`}
            onClick={() => selectType("EXPENSE")}
            aria-pressed={!isIncome}
          >
            Расход
          </button>
          <button
            type="button"
            className={`type-switch-button${isIncome ? " is-active" : ""}`}
            onClick={() => selectType("INCOME")}
            aria-pressed={isIncome}
          >
            Доход
          </button>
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
            title="Категорию подберёт локальная логика или ИИ в фоне"
          >
            <input
              type="radio"
              name="categoryId"
              value=""
              checked={categoryId === ""}
              onChange={() => chooseCategory("")}
            />
            <span className="chip-icon" aria-hidden="true">
              ✦
            </span>
            <span>Автоматически</span>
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
                onChange={() => chooseCategory(category.id)}
              />
              <span className="chip-icon" aria-hidden="true">
                {category.icon}
              </span>
              <span>{category.name}</span>
            </label>
          ))}
        </div>
        <p className="category-picker-hint">
          {categoryTouched && categoryId
            ? "Категория выбрана вручную — ИИ не будет её менять."
            : suggestedCategory
              ? `Предложено по ключевым словам: «${suggestedCategory.name}». Можно изменить.`
              : isIncome
                ? "Если не выбирать, доход попадёт в категорию по умолчанию."
                : "Если не выбирать, категория будет подобрана автоматически."}
        </p>
      </fieldset>

      <div className="quick-fields">
        <label className="field">
          <span>
            {isIncome ? "Источник" : "Где"} <em>необязательно</em>
          </span>
          <input
            value={merchant}
            onChange={(event) => setMerchant(event.target.value)}
            placeholder={isIncome ? "Зарплата, подработка…" : "Пятёрочка, кофейня у дома…"}
            maxLength={120}
            autoComplete="off"
          />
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
          <CheckIcon width={17} height={17} />
          {isIncome ? "Доход добавлен." : "Расход добавлен."} Запись уже в истории.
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
        {isSubmitting
          ? "Сохраняем…"
          : isIncome
            ? "Добавить доход"
            : "Добавить расход"}
      </button>
    </form>
  );
}
