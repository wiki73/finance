"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { RefreshIcon, SpinnerIcon } from "@/components/icons";
import { parseApiError } from "@/lib/api/client";
import type { AiOverviewDTO } from "@/types";

type AiCategorizationPanelProps = {
  overview: AiOverviewDTO;
};

export function AiCategorizationPanel({ overview }: AiCategorizationPanelProps) {
  const router = useRouter();
  const [pending, setPending] = useState(
    overview.counts.PENDING + overview.counts.PROCESSING,
  );
  const [isQueueing, setIsQueueing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setPending(overview.counts.PENDING + overview.counts.PROCESSING);
  }, [overview]);

  useEffect(() => {
    if (pending === 0) return;
    let cancelled = false;

    const timer = window.setInterval(async () => {
      try {
        const response = await fetch("/api/ai/status", { cache: "no-store" });
        if (!response.ok || cancelled) return;
        const payload = (await response.json()) as { data: AiOverviewDTO };
        const next =
          payload.data.counts.PENDING + payload.data.counts.PROCESSING;
        if (cancelled) return;
        setPending(next);
        router.refresh();
      } catch {
        // The next poll will try again; background work is durable.
      }
    }, 5000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [pending, router]);

  async function handleRecalculate() {
    setIsQueueing(true);
    setError(null);
    setMessage(null);

    try {
      const response = await fetch("/api/ai/classify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope: "all" }),
      });

      if (!response.ok) {
        const apiError = await parseApiError(response);
        setError(apiError.message);
        return;
      }

      const payload = (await response.json()) as { data: { queued: number } };
      setPending((current) => current + payload.data.queued);
      setMessage(
        payload.data.queued > 0
          ? `В очередь добавлено расходов: ${payload.data.queued}. Категории обновятся в фоне.`
          : "Новых расходов для пересчёта нет.",
      );
      router.refresh();
    } catch {
      setError("Не удалось связаться с сервером. Проверьте подключение");
    } finally {
      setIsQueueing(false);
    }
  }

  const isWorking = pending > 0;

  return (
    <section className="panel ai-panel" aria-labelledby="ai-title">
      <div className="ai-intro">
        <span className="ai-orb" aria-hidden="true">
          ✦
        </span>
        <div className="ai-copy">
          <p className="eyebrow">Фоновая классификация</p>
          <h2 id="ai-title">ИИ-категории</h2>
          <p>
            {overview.configured
              ? "Категории и разделы еды подбираются автоматически. Ручной выбор не меняется."
              : "Добавьте POLZA_AI_API_KEY в .env — пока работает подбор по ключевым словам."}{" "}
            {!overview.configured ? (
              <a
                className="text-link"
                href="https://polza.ai/dashboard/api-keys"
                target="_blank"
                rel="noreferrer"
              >
                Получить ключ
              </a>
            ) : null}
          </p>
        </div>
      </div>

      <div className="ai-metrics">
        <div>
          <strong>{pending}</strong>
          <span>в очереди</span>
        </div>
        <div>
          <strong>{overview.classifiedByAi}</strong>
          <span>определил ИИ</span>
        </div>
        <div>
          <strong>{overview.foodGroupCount}</strong>
          <span>разделов еды</span>
        </div>
      </div>

      <div className="ai-action">
        <span className={`ai-state ${overview.configured ? "is-on" : "is-off"}`}>
          {overview.configured ? "Polza.ai подключён" : "ИИ не настроен"}
        </span>
        <span className="ai-model" title="Модель Polza.ai">
          {overview.model}
        </span>
        <button
          type="button"
          className="secondary-button ai-button"
          onClick={handleRecalculate}
          disabled={isQueueing}
        >
          {isQueueing ? (
            <SpinnerIcon className="spinner" />
          ) : (
            <RefreshIcon width={16} height={16} />
          )}
          {isQueueing ? "Ставим в очередь…" : "Пересчитать категории"}
        </button>
        {isWorking ? (
          <span className="ai-working" role="status">
            <SpinnerIcon className="spinner" /> Классифицируем…
          </span>
        ) : null}
      </div>

      {error ? (
        <p className="form-message form-message-error" role="alert">
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="form-message form-message-success" role="status">
          {message}
        </p>
      ) : null}
      {overview.lastError ? (
        <p className="ai-last-error" title={overview.lastError}>
          Последняя ошибка: {overview.lastError}
        </p>
      ) : null}
    </section>
  );
}
