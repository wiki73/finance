# Траты — личный учёт расходов

MVP-приложение для ежедневного учёта личных расходов: быстрая запись траты,
сводка за месяц, разбивка по категориям и история с фильтрами. Стек — **Next.js
(App Router, TypeScript)**, **PostgreSQL**, **Prisma ORM** и **Docker Compose**.

В модели данных уже заложены `Receipt` и `ReceiptItem`, чтобы на следующем этапе
подключить загрузку чеков и OCR без переписывания основной схемы.

## Быстрый старт в Docker

```bash
cp .env.example .env
docker compose up --build
```

Откройте [http://localhost:3000](http://localhost:3000).

При старте контейнер приложения ждёт готовности PostgreSQL, применяет миграции
Prisma и добавляет базовые категории (сид идемпотентен). Если порт 3000 занят:

```bash
APP_PORT=3001 docker compose up --build
```

Остановить стек:

```bash
docker compose down
```

Удалить контейнеры вместе с данными PostgreSQL:

```bash
docker compose down -v
```

## Локальная разработка

Требования: Node.js 22+ и Docker.

```bash
# 1. Переменные окружения
cp .env.example .env

# 2. Только PostgreSQL в Docker
docker compose up -d db

# 3. Зависимости
npm ci

# 4. Prisma Client, миграции и базовые категории
npm run db:generate
npm run db:deploy
npm run db:seed

# 5. Dev-сервер
npm run dev
```

Приложение будет доступно на [http://localhost:3000](http://localhost:3000).
Для изменения схемы во время разработки используйте
`npm run db:migrate -- --name <название_миграции>`.

## Переменные окружения

| Переменная | Назначение | Значение по умолчанию |
| --- | --- | --- |
| `DATABASE_URL` | Строка подключения Prisma | `postgresql://expenses:expenses@localhost:5432/expenses?schema=public` |
| `POSTGRES_USER` | Пользователь PostgreSQL для Compose | `expenses` |
| `POSTGRES_PASSWORD` | Пароль PostgreSQL для Compose | `expenses` |
| `POSTGRES_DB` | Имя базы | `expenses` |
| `POSTGRES_PORT` | Порт PostgreSQL на хосте | `5432` |
| `APP_PORT` | Порт приложения в Compose | `3000` |
| `APP_TIMEZONE` | Часовой пояс для границ месяцев/дней и вывода дат | `Europe/Moscow` |

Внутри Compose приложение получает отдельный `DATABASE_URL` с хостом `db`,
поэтому значение из `.env` для локального запуска ему не мешает.

> Для реального деплоя обязательно замените пароли и не публикуйте приложение в
> интернет без слоя аутентификации: MVP рассчитан на локальное/личное
> использование.

## Команды

| Команда | Что делает |
| --- | --- |
| `npm run dev` | Запускает Next.js в режиме разработки |
| `npm run build` | Генерирует Prisma Client и собирает production-сборку |
| `npm run start` | Запускает production-сервер |
| `npm run typecheck` | Проверяет TypeScript |
| `npm run db:generate` | Генерирует Prisma Client |
| `npm run db:migrate` | Создаёт и применяет миграцию в dev-режиме |
| `npm run db:deploy` | Применяет существующие миграции |
| `npm run db:seed` | Добавляет базовые категории |
| `npm run db:studio` | Открывает Prisma Studio |

## API

Все суммы в API — **целые числа в копейках** (`12550` = `125,50 ₽`).
Даты — ISO 8601 с таймзоной (`2026-12-03T15:30:00.000Z`).

### Расходы

| Метод | Путь | Описание |
| --- | --- | --- |
| `GET` | `/api/expenses` | Список расходов |
| `POST` | `/api/expenses` | Создать расход |
| `GET` | `/api/expenses/:id` | Получить расход |
| `PATCH` | `/api/expenses/:id` | Частично обновить расход |
| `DELETE` | `/api/expenses/:id` | Удалить расход (`204`) |

Параметры списка:

- `categoryId` — фильтр по категории;
- `from` / `to` — границы периода в формате `YYYY-MM-DD`, включительно;
- `range=all` — без ограничения по дате;
- `limit` — от 1 до 200, по умолчанию 200.

Если период не указан, используется текущий месяц в `APP_TIMEZONE`. Параметры
`from` и `to` передаются только вместе; `range=all` нельзя сочетать с датами.

Пример создания:

```bash
curl -X POST http://localhost:3000/api/expenses \
  -H 'Content-Type: application/json' \
  -d '{
    "amount": 24590,
    "merchant": "Пятёрочка",
    "note": "Продукты на неделю",
    "spentAt": "2026-12-03T15:30:00.000Z",
    "categoryId": "<category-id>"
  }'
```

Обязательные поля: `amount`, `merchant`, `spentAt`, `categoryId`. `currency` по
умолчанию `RUB`. `note` необязателен.

### Категории

| Метод | Путь | Описание |
| --- | --- | --- |
| `GET` | `/api/categories` | Список категорий |
| `POST` | `/api/categories` | Создать категорию |

Тело создания: `{ "name": "Здоровье", "color": "#3C8C8C", "icon": "💊" }`.
`color` — `#RRGGBB`, `icon` — короткая строка/эмодзи. Название уникально.

### Сводка

| Метод | Путь | Описание |
| --- | --- | --- |
| `GET` | `/api/summary` | Сумма, количество и разбивка по категориям |

Принимает те же `categoryId`, `from`, `to`, `range`, что и список. По умолчанию
считает текущий месяц. Ответ содержит `total`, `expenseCount`, `currency`,
`byCategory[]` (сумма, количество и доля в процентах) и `period`.

### Служебное

`GET /api/health` — проверка приложения и соединения с PostgreSQL; используется
healthcheck-ом Docker.

### Ошибки

Единый формат:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Проверьте заполненные поля",
    "fields": { "amount": ["Сумма должна быть больше нуля"] }
  }
}
```

Некорректный JSON — `400`, ошибка валидации — `400`, отсутствующая запись —
`404`, дубликат категории — `409`.

## Модель данных

- **Category** — `id`, уникальное `name`, `color`, `icon`, `createdAt`.
- **Expense** — `id`, `amount` (Int, копейки), `currency` (`RUB` по умолчанию),
  `merchant`, `note?`, `spentAt`, `categoryId`, `createdAt`, `updatedAt`.
- **Receipt** — `id`, `expenseId?`, `rawText?`, `imageUrl?`,
  `status: PENDING | PARSED | FAILED`, `createdAt`.
- **ReceiptItem** — `id`, `receiptId`, `name`, `quantity` (Decimal),
  `price` (Int, копейки), `total` (Int, копейки).

Связи и индексы:

```text
Category 1 ── * Expense 1 ── * Receipt 1 ── * ReceiptItem
```

`Receipt.expenseId` необязателен: чек можно загрузить и распознать до создания
расхода, а затем привязать к готовой записи. Удаление расхода не удаляет чек
(`SetNull`), удаление чека каскадно удаляет его позиции. Индексы по `spentAt`,
`categoryId + spentAt`, `expenseId`, `status` и `receiptId` подготовлены под
историю и будущую обработку чеков.

### Сид категорий

`npm run db:seed` создаёт (или обновляет цвета/иконки) категории:

- Продукты
- Кафе и рестораны
- Транспорт
- Дом и быт
- Подписки
- Разное

## Архитектура

```text
prisma/
  schema.prisma            схема БД и задел под чеки
  migrations/              SQL-миграции
  seed.ts                  базовые категории
src/
  app/
    page.tsx               серверная главная страница
    api/                   Route Handlers (REST)
  components/              UI: форма, сводка, фильтры, список, модальные окна
  lib/
    validations/           схемы Zod
    services/              доступ к данным и агрегация
    filters.ts             разрешение периода и фильтров
    dates.ts / format.ts   работа с часовым поясом и форматированием
    api/                   обработка HTTP-ошибок
    prisma.ts              singleton Prisma Client
  types/                   DTO для UI
```

- Серверные компоненты читают данные напрямую через сервисы и не делают лишних
  HTTP-запросов к собственному API.
- Мутации из UI идут в REST Route Handlers; после успеха клиент вызывает
  `router.refresh()` и получает свежий серверный рендер.
- Валидация сосредоточена в `src/lib/validations`, бизнес-операции — в
  `src/lib/services`, HTTP-слой только парсит запрос и отдаёт ошибки.
- Суммы хранятся в минорных единицах в `Int`, чтобы избежать ошибок округления.
- `APP_TIMEZONE` задаёт календарные границы для фильтров и сводки. Даты в форме
  интерпретируются в этом часовом поясе.

## Следующий этап: чеки и OCR

Схема уже позволяет двигаться дальше без миграции основных таблиц:

1. Добавить endpoint загрузки изображения чека и создавать `Receipt` со статусом
   `PENDING` (можно без `expenseId`).
2. Обработчик OCR/парсинга заполняет `rawText`, создаёт `ReceiptItem` и меняет
   статус на `PARSED` или `FAILED`.
3. UI показывает распознанные позиции, пользователь подтверждает итог.
4. После подтверждения создаётся `Expense`, а `Receipt.expenseId` связывает чек с
   расходом.

Для этого достаточно добавить новые сервис/Route Handler и UI-шаг поверх текущих
слоёв; модель `Expense` и API расходов останутся прежними.
