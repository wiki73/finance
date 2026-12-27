"use client";

import { useState, type CSSProperties, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { PencilIcon, PlusIcon, SpinnerIcon, TrashIcon } from "@/components/icons";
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
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("🏷️");
  const [color, setColor] = useState("#3C8C8C");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deleting, setDeleting] = useState<CategoryDTO | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [success, setSuccess] = useState<string | null>(null);

  const editingCategory = editingId
    ? [...categories, ...foodGroups].find((category) => category.id === editingId) ?? null
    : null;

  function openModal() {
    setError(null);
    setFieldErrors({});
    setSuccess(null);
    resetForm();
    setIsOpen(true);
  }

  function resetForm() {
    setEditingId(null);
    setName("");
    setIcon("🏷️");
    setColor("#3C8C8C");
    setFieldErrors({});
  }

  function startEdit(category: CategoryDTO) {
    setError(null);
    setSuccess(null);
    setFieldErrors({});
    setEditingId(category.id);
    setName(category.name);
    setIcon(category.icon);
    setColor(category.color);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (!name.trim()) {
      setFieldErrors({ name: ["Укажите название категории"] });
      setError("Проверьте название категории");
      return;
    }

    setIsSubmitting(true);
    setFieldErrors({});

    try {
      const url = editingId ? `/api/categories/${editingId}` : "/api/categories";
      const response = await fetch(url, {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), icon, color }),
      });

      if (!response.ok) {
        const apiError = await parseApiError(response);
        setFieldErrors(apiError.fields);
        setError(apiError.message);
        return;
      }

      setSuccess(editingId ? "Категория обновлена." : "Категория добавлена — её можно выбрать сразу.");
      resetForm();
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
    setSuccess(null);

    try {
      const response = await fetch(`/api/categories/${deleting.id}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const apiError = await parseApiError(response);
        setError(apiError.message);
        return;
      }
      setSuccess(
        deleting.kind === "food"
          ? "Раздел удалён. Позиции чеков остались без категории."
          : "Категория удалена. Операции перенесены в «Разное».",
      );
      setDeleting(null);
      router.refresh();
    } catch {
      setError("Не удалось связаться с сервером. Проверьте подключение");
    } finally {
      setIsDeleting(false);
    }
  }

  const nameError = firstFieldError(fieldErrors, "name");
  const allCategories = [...categories, ...foodGroups];

  return (
    <>
      <button type="button" className="secondary-button header-action" onClick={openModal}>
        <PlusIcon width={17} height={17} />
        Категории
      </button>

      {isOpen ? (
        <Modal title="Категории" eyebrow="Настройка" onClose={() => setIsOpen(false)}>
          <div className="category-manager">
            <div className="category-manager-section">
              <p className="section-label">Категории операций</p>
              <div className="category-manage-list">
                {categories.map((category) => (
                  <div key={category.id} className="category-manage-row">
                    <span
                      className="category-dot"
                      style={{ backgroundColor: category.color }}
                    />
                    <span aria-hidden="true">{category.icon}</span>
                    <span className="category-manage-name">{category.name}</span>
                    <small>{category.usageCount ?? 0} опер.</small>
                    <div className="category-manage-actions">
                      <button
                        type="button"
                        className="icon-button"
                        onClick={() => startEdit(category)}
                        aria-label={`Изменить категорию ${category.name}`}
                      >
                        <PencilIcon width={15} height={15} />
                      </button>
                      <button
                        type="button"
                        className="icon-button icon-button-danger"
                        disabled={category.isSystem}
                        title={
                          category.isSystem
                            ? "Системную категорию нельзя удалить"
                            : "Удалить категорию"
                        }
                        onClick={() => {
                          setError(null);
                          setSuccess(null);
                          setDeleting(category);
                        }}
                        aria-label={`Удалить категорию ${category.name}`}
                      >
                        <TrashIcon width={15} height={15} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {foodGroups.length > 0 ? (
              <div className="category-manager-section">
                <p className="section-label">Разделы продуктов в чеках</p>
                <div className="category-manage-list">
                  {foodGroups.map((group) => (
                    <div key={group.id} className="category-manage-row">
                      <span
                        className="category-dot"
                        style={{ backgroundColor: group.color }}
                      />
                      <span aria-hidden="true">{group.icon}</span>
                      <span className="category-manage-name">{group.name}</span>
                      <small>{group.usageCount ?? 0} поз.</small>
                      <div className="category-manage-actions">
                        <button
                          type="button"
                          className="icon-button"
                          onClick={() => startEdit(group)}
                          aria-label={`Изменить раздел ${group.name}`}
                        >
                          <PencilIcon width={15} height={15} />
                        </button>
                        <button
                          type="button"
                          className="icon-button icon-button-danger"
                          onClick={() => {
                            setError(null);
                            setSuccess(null);
                            setDeleting(group);
                          }}
                          aria-label={`Удалить раздел ${group.name}`}
                        >
                          <TrashIcon width={15} height={15} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <p className="category-tree-note">
                  Эти разделы используются только в аналитике чеков и не меняют
                  категории финансовых операций.
                </p>
              </div>
            ) : null}

            <form className="modal-form category-form" onSubmit={handleSubmit} noValidate>
              <div className="category-form-head">
                <p className="section-label">
                  {editingCategory
                    ? `Редактировать: ${editingCategory.name}`
                    : "Добавить категорию операции"}
                </p>
                {editingCategory ? (
                  <button type="button" className="text-link" onClick={resetForm}>
                    Отмена
                  </button>
                ) : null}
              </div>

              <label className="field">
                <span>Название</span>
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Например, Здоровье"
                  maxLength={40}
                  autoComplete="off"
                  disabled={editingCategory?.isSystem ?? false}
                  aria-invalid={Boolean(nameError)}
                />
                {editingCategory?.isSystem ? (
                  <small className="field-hint">
                    Системную категорию нельзя переименовать, но можно изменить цвет и иконку.
                  </small>
                ) : null}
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
                  {success}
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
                  {isSubmitting ? (
                    <SpinnerIcon className="spinner" />
                  ) : (
                    <PlusIcon width={18} height={18} />
                  )}
                  {isSubmitting
                    ? "Сохраняем…"
                    : editingCategory
                      ? "Сохранить"
                      : "Добавить"}
                </button>
              </div>
            </form>
          </div>
        </Modal>
      ) : null}

      {deleting ? (
        <Modal
          title="Удалить категорию?"
          eyebrow="Подтверждение"
          size="small"
          onClose={() => {
            if (!isDeleting) setDeleting(null);
          }}
        >
          <div className="confirm-content">
            <p>
              Категория «{deleting.name}» будет удалена.
              {deleting.kind === "food"
                ? ` Позиции чеков в этом разделе (${deleting.usageCount ?? 0}) останутся без категории.`
                : (deleting.usageCount ?? 0) > 0
                  ? ` ${deleting.usageCount} операций будут перенесены в «Разное».`
                  : " Связанных операций нет."}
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
    </>
  );
}
