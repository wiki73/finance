"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { AnimatedMoney } from "@/components/animated-money";
import { PencilIcon, PiggyBankIcon, PlusIcon, SpinnerIcon, TrashIcon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { firstFieldError, parseApiError } from "@/lib/api/client";
import {
  formatBpsAsPercent,
  formatMoney,
  formatPercent,
} from "@/lib/format";
import {
  formatAmountInput,
  kopecksToRublesInput,
  parseRublesToKopecksAllowZero,
} from "@/lib/money";
import type { SavingsAccountDTO, SavingsSummaryDTO } from "@/types";

type SavingsManagerProps = {
  accounts: SavingsAccountDTO[];
  summary: SavingsSummaryDTO;
  timeZone: string;
};

function rateToInput(bps: number | null): string {
  if (bps === null) return "";
  return (bps / 100).toString().replace(".", ",");
}

function parseRateToBps(value: string): number | null | "invalid" {
  const normalized = value.trim().replace(",", ".").replace(/\s/g, "");
  if (!normalized) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return "invalid";
  const percent = Number(normalized);
  if (!Number.isFinite(percent) || percent < 0 || percent > 100) return "invalid";
  return Math.round(percent * 100);
}

export function SavingsManager({
  accounts,
  summary,
  timeZone,
}: SavingsManagerProps) {
  const router = useRouter();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SavingsAccountDTO | null>(null);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("0");
  const [ratePercent, setRatePercent] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deleting, setDeleting] = useState<SavingsAccountDTO | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  function openCreate() {
    setEditing(null);
    setName("");
    setAmount("0");
    setRatePercent("");
    setError(null);
    setFieldErrors({});
    setModalOpen(true);
  }

  function openEdit(account: SavingsAccountDTO) {
    setEditing(account);
    setName(account.name);
    setAmount(kopecksToRublesInput(account.amount));
    setRatePercent(rateToInput(account.annualRateBps));
    setError(null);
    setFieldErrors({});
    setModalOpen(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});

    const nextErrors: Record<string, string[]> = {};
    const kopecks = parseRublesToKopecksAllowZero(amount);
    const bps = parseRateToBps(ratePercent);

    if (!name.trim()) nextErrors.name = ["Укажите название счёта"];
    if (kopecks === null) nextErrors.amount = ["Укажите корректную сумму"];
    if (bps === "invalid") {
      nextErrors.rate = ["Ставка должна быть числом от 0 до 100"];
    }

    if (Object.keys(nextErrors).length > 0 || kopecks === null || bps === "invalid") {
      setFieldErrors(nextErrors);
      setError("Проверьте заполненные поля");
      return;
    }

    setIsSubmitting(true);
    try {
      const url = editing
        ? `/api/savings/accounts/${editing.id}`
        : "/api/savings/accounts";
      const response = await fetch(url, {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          amount: kopecks,
          currency: "RUB",
          annualRateBps: bps,
        }),
      });

      if (!response.ok) {
        const apiError = await parseApiError(response);
        setFieldErrors(apiError.fields);
        setError(apiError.message);
        return;
      }

      setModalOpen(false);
      router.refresh();
    } catch {
      setError("Не удалось связаться с сервером. Проверьте подключение");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleDelete() {
    if (!deleting) return;
    setIsDeleting(true);
    setError(null);
    try {
      const response = await fetch(`/api/savings/accounts/${deleting.id}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const apiError = await parseApiError(response);
        setError(apiError.message);
        return;
      }
      setDeleting(null);
      router.refresh();
    } catch {
      setError("Не удалось связаться с сервером");
    } finally {
      setIsDeleting(false);
    }
  }

  const nameError = firstFieldError(fieldErrors, "name");
  const amountError = firstFieldError(fieldErrors, "amount");
  const rateError = firstFieldError(fieldErrors, "rate", "annualRateBps");
  const maxHistory = Math.max(1, ...summary.history.map((point) => point.total));

  return (
    <div className="savings-page">
      <header className="page-heading-row">
        <div>
          <p className="eyebrow">Накопления и счета</p>
          <h1 className="page-title">Сбережения</h1>
          <p className="page-subtitle">
            Ручной учёт счетов и накоплений. Сбережения не считаются расходами и
            не меняют финансовую статистику.
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className="primary-button" onClick={openCreate}>
            <PlusIcon width={18} height={18} />
            Новый счёт
          </button>
        </div>
      </header>

      <section className="savings-hero panel reveal-card" aria-labelledby="savings-total-title">
        <div className="savings-hero-main">
          <p className="eyebrow">Всего накоплено</p>
          <AnimatedMoney amount={summary.total} className="savings-total" />
          <p className="savings-hero-note">
            {summary.accountCount === 0
              ? "Добавьте первый счёт или накопление"
              : `На ${summary.accountCount} ${summary.accountCount === 1 ? "счёте" : "счетах"}`}
            {summary.previousTotal !== null && summary.changeAmount !== null
              ? ` · ${summary.changeAmount >= 0 ? "+" : "−"}${formatMoney(Math.abs(summary.changeAmount))} к предыдущему значению`
              : ""}
          </p>
        </div>

        <div className="savings-forecast-grid">
          <div>
            <span>Оценка дохода за месяц</span>
            <strong>{formatMoney(summary.estimatedMonthlyIncome)}</strong>
          </div>
          <div>
            <span>Оценка дохода за год</span>
            <strong>{formatMoney(summary.estimatedAnnualIncome)}</strong>
          </div>
        </div>

        <p className="savings-disclaimer">
          Прогноз рассчитан по указанным вами ставкам и текущим остаткам. Это
          расчётная оценка, а не фактические начисления банка.
        </p>

        {summary.history.length > 1 ? (
          <div className="savings-history" aria-label="История общей суммы накоплений">
            <div className="savings-history-head">
              <span>История изменений</span>
              <span>Последние значения</span>
            </div>
            <div className="savings-history-bars">
              {summary.history.slice(-12).map((point) => (
                <div key={point.recordedAt} className="savings-history-item">
                  <div className="savings-history-track">
                    <span
                      style={{
                        height: `${Math.max(6, (point.total / maxHistory) * 100)}%`,
                      }}
                      title={formatMoney(point.total)}
                    />
                  </div>
                  <small>
                    {new Intl.DateTimeFormat("ru-RU", {
                      timeZone,
                      day: "numeric",
                      month: "short",
                    })
                      .format(new Date(point.recordedAt))
                      .replace(".", "")}
                  </small>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      {accounts.length === 0 ? (
        <div className="panel empty-state savings-empty">
          <span className="empty-icon" aria-hidden="true">
            <PiggyBankIcon width={30} height={30} />
          </span>
          <h3>Счетов пока нет</h3>
          <p>
            Создайте «Резерв», «Накопительный счёт» или «Отпуск», укажите сумму
            и, при желании, годовую ставку.
          </p>
          <button type="button" className="primary-button" onClick={openCreate}>
            <PlusIcon width={18} height={18} />
            Добавить счёт
          </button>
        </div>
      ) : (
        <section className="savings-accounts-section" aria-labelledby="savings-accounts-title">
          <div className="section-heading-row">
            <div>
              <p className="eyebrow">Распределение</p>
              <h2 id="savings-accounts-title">Мои счета</h2>
            </div>
          </div>

          <ul className="savings-card-grid">
            {accounts.map((account, index) => {
              const share =
                summary.total > 0
                  ? Math.round((account.amount / summary.total) * 100)
                  : 0;
              return (
                <li
                  key={account.id}
                  className="savings-card reveal-card"
                  style={{ animationDelay: `${Math.min(index * 35, 200)}ms` }}
                >
                  <div className="savings-card-head">
                    <span className="savings-card-icon" aria-hidden="true">
                      <PiggyBankIcon width={21} height={21} />
                    </span>
                    <div>
                      <h3>{account.name}</h3>
                      <span>
                        {account.annualRateBps !== null && account.annualRateBps > 0
                          ? `${formatBpsAsPercent(account.annualRateBps)} годовых`
                          : "Без процентов"}
                      </span>
                    </div>
                    <div className="savings-card-actions">
                      <button
                        type="button"
                        className="icon-button"
                        onClick={() => openEdit(account)}
                        aria-label={`Редактировать счёт ${account.name}`}
                      >
                        <PencilIcon width={16} height={16} />
                      </button>
                      <button
                        type="button"
                        className="icon-button icon-button-danger"
                        onClick={() => {
                          setError(null);
                          setDeleting(account);
                        }}
                        aria-label={`Удалить счёт ${account.name}`}
                      >
                        <TrashIcon width={16} height={16} />
                      </button>
                    </div>
                  </div>

                  <AnimatedMoney amount={account.amount} className="savings-card-amount" />

                  <div className="savings-share">
                    <div className="savings-share-bar">
                      <span style={{ width: `${share}%` }} />
                    </div>
                    <small>{share}% от всех накоплений</small>
                  </div>

                  <dl className="savings-card-stats">
                    <div>
                      <dt>Оценка за месяц</dt>
                      <dd>{formatMoney(account.estimatedMonthlyIncome)}</dd>
                    </div>
                    <div>
                      <dt>Оценка за год</dt>
                      <dd>{formatMoney(account.estimatedAnnualIncome)}</dd>
                    </div>
                  </dl>

                  {account.changeAmount !== null ? (
                    <p
                      className={`savings-change${
                        account.changeAmount > 0
                          ? " is-up"
                          : account.changeAmount < 0
                            ? " is-down"
                            : ""
                      }`}
                    >
                      {account.changeAmount === 0
                        ? "Без изменений с прошлого значения"
                        : `${account.changeAmount > 0 ? "+" : "−"}${formatMoney(Math.abs(account.changeAmount))} к прошлому значению`}
                    </p>
                  ) : (
                    <p className="savings-change">История изменений только началась</p>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {modalOpen ? (
        <Modal
          title={editing ? "Редактировать счёт" : "Новый счёт"}
          eyebrow="Сбережения"
          onClose={() => {
            if (!isSubmitting) setModalOpen(false);
          }}
        >
          <form className="modal-form" onSubmit={handleSubmit} noValidate>
            <div className="modal-form-grid">
              <label className="field field-wide">
                <span>Название</span>
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Например, Резерв или Отпуск"
                  maxLength={80}
                  autoComplete="off"
                  aria-invalid={Boolean(nameError)}
                />
                {nameError ? <small className="field-error">{nameError}</small> : null}
              </label>

              <label className="field">
                <span>Текущая сумма, ₽</span>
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
                <span>
                  Годовая ставка, % <em>необязательно</em>
                </span>
                <input
                  value={ratePercent}
                  onChange={(event) => setRatePercent(formatAmountInput(event.target.value))}
                  placeholder="Например, 8,5"
                  inputMode="decimal"
                  autoComplete="off"
                  aria-invalid={Boolean(rateError)}
                />
                {rateError ? <small className="field-error">{rateError}</small> : null}
                <small className="field-hint">
                  Оставьте пустым или 0, если счёт без процентной доходности.
                </small>
              </label>
            </div>

            {error ? (
              <p className="form-message form-message-error" role="alert">
                {error}
              </p>
            ) : null}

            <div className="modal-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() => setModalOpen(false)}
                disabled={isSubmitting}
              >
                Отмена
              </button>
              <button type="submit" className="primary-button" disabled={isSubmitting}>
                {isSubmitting ? <SpinnerIcon className="spinner" /> : null}
                {isSubmitting
                  ? "Сохраняем…"
                  : editing
                    ? "Сохранить"
                    : "Добавить счёт"}
              </button>
            </div>
          </form>
        </Modal>
      ) : null}

      {deleting ? (
        <Modal
          title="Удалить счёт?"
          eyebrow="Подтверждение"
          size="small"
          onClose={() => {
            if (!isDeleting) setDeleting(null);
          }}
        >
          <div className="confirm-content">
            <p>
              Счёт «{deleting.name}» и его история изменений будут удалены. Это не
              создаст расход и не изменит финансовую статистику.
            </p>
            {error ? (
              <p className="form-message form-message-error" role="alert">
                {error}
              </p>
            ) : null}
            <div className="modal-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() => setDeleting(null)}
                disabled={isDeleting}
              >
                Отмена
              </button>
              <button
                type="button"
                className="danger-button"
                onClick={handleDelete}
                disabled={isDeleting}
              >
                {isDeleting ? <SpinnerIcon className="spinner" /> : null}
                {isDeleting ? "Удаляем…" : "Удалить"}
              </button>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
