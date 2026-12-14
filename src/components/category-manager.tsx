"use client";

import { useState, type CSSProperties, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { PlusIcon, SpinnerIcon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { firstFieldError, parseApiError } from "@/lib/api/client";
import type { CategoryDTO } from "@/types";

const ICON_OPTIONS = ["🛒", "☕", "🚌", "🏠", "◉", "🎬", "💊", "🎁", "✈️", "💡", "🐾", "🏷️"];
const COLOR_OPTIONS = [
  "#5B8C51",
  "#D9774E",
  "#4F7CAC",
  "#B08B57",
  "#8A6BBE",
  "#C0546B",
  "#3C8C8C",
  "#7A837C",
];

type CategoryManagerProps = {
  categories: CategoryDTO[];
  foodGroups: CategoryDTO[];
};

export function CategoryManager({ categories, foodGroups }: CategoryManagerProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("🏷️");
  const [color, setColor] = useState("#3C8C8C");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [success, setSuccess] = useState(false);

  function openModal() {
    setError(null);
    setFieldErrors({});
    setSuccess(false);
    setIsOpen(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(false);

    if (!name.trim()) {
      setFieldErrors({ name: ["Укажите название категории"] });
      setError("Проверьте название категории");
      return;
    }

    setIsSubmitting(true);
    setFieldErrors({});

    try {
      const response = await fetch("/api/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), icon, color }),
      });

      if (!response.ok) {
        const apiError = await parseApiError(response);
        setFieldErrors(apiError.fields);
        setError(apiError.message);
        return;
      }

      setName("");
      setSuccess(true);
      router.refresh();
    } catch {
      setError("Не удалось связаться с сервером. Проверьте подключение");
    } finally {
      setIsSubmitting(false);
    }
  }

  const nameError = firstFieldError(fieldErrors, "name");

  return (
    <>
      <button type="button" className="secondary-button header-action" onClick={openModal}>
        <PlusIcon width={17} height={17} />
        Новая категория
      </button>

      {isOpen ? (
        <Modal title="Категории" eyebrow="Настройка" onClose={() => setIsOpen(false)}>
          {categories.length > 0 ? (
            <div className="existing-categories">
              <p className="section-label">Уже в коллекции</p>
              <div className="existing-categories-list">
                {categories.map((category) => (
                  <span key={category.id} className="existing-category">
                    <span
                      className="category-dot"
                      style={{ backgroundColor: category.color }}
                    />
                    <span aria-hidden="true">{category.icon}</span>
                    {category.name}
                  </span>
                ))}
              </div>
            </div>
          ) : null}

          {foodGroups.length > 0 ? (
            <div className="existing-categories">
              <p className="section-label">Разделы внутри «Еды»</p>
              <div className="existing-categories-list">
                {foodGroups.map((group) => (
                  <span key={group.id} className="existing-category">
                    <span
                      className="category-dot"
                      style={{ backgroundColor: group.color }}
                    />
                    <span aria-hidden="true">{group.icon}</span>
                    {group.name}
                  </span>
                ))}
              </div>
              <p className="category-tree-note">
                По этим разделам ИИ раскладывает позиции чеков. Например, мясо,
                молоко и хлеб считаются отдельно.
              </p>
            </div>
          ) : null}

          <form className="modal-form category-form" onSubmit={handleSubmit} noValidate>
            <p className="section-label">Добавить новую</p>
            <label className="field">
              <span>Название</span>
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Например, Здоровье"
                maxLength={40}
                autoComplete="off"
                aria-invalid={Boolean(nameError)}
              />
              {nameError ? <small className="field-error">{nameError}</small> : null}
            </label>

            <fieldset className="choice-field">
              <legend>Иконка</legend>
              <div className="icon-choices">
                {ICON_OPTIONS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={`icon-choice${icon === option ? " is-selected" : ""}`}
                    onClick={() => setIcon(option)}
                    aria-label={`Иконка ${option}`}
                    aria-pressed={icon === option}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset className="choice-field">
              <legend>Цвет</legend>
              <div className="color-choices">
                {COLOR_OPTIONS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={`color-choice${color === option ? " is-selected" : ""}`}
                    style={{ "--choice-color": option } as CSSProperties}
                    onClick={() => setColor(option)}
                    aria-label={`Цвет ${option}`}
                    aria-pressed={color === option}
                  />
                ))}
                <label className="color-custom" title="Свой цвет">
                  <span className="sr-only">Свой цвет</span>
                  <input
                    type="color"
                    value={color}
                    onChange={(event) => setColor(event.target.value)}
                  />
                  +
                </label>
              </div>
            </fieldset>

            <div
              className="category-preview"
              style={{ "--preview-color": color } as CSSProperties}
            >
              <span>{icon}</span>
              <strong>{name.trim() || "Новая категория"}</strong>
              <small>Так она будет выглядеть в списке</small>
            </div>

            {error ? (
              <p className="form-message form-message-error" role="alert">
                {error}
              </p>
            ) : null}
            {success ? (
              <p className="form-message form-message-success" role="status">
                Категория добавлена — можно использовать её сразу.
              </p>
            ) : null}

            <div className="modal-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() => setIsOpen(false)}
              >
                Закрыть
              </button>
              <button type="submit" className="primary-button" disabled={isSubmitting}>
                {isSubmitting ? <SpinnerIcon className="spinner" /> : <PlusIcon width={18} height={18} />}
                {isSubmitting ? "Добавляем…" : "Добавить категорию"}
              </button>
            </div>
          </form>
        </Modal>
      ) : null}
    </>
  );
}
