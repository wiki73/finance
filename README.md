# Траты — личный учёт расходов

MVP-приложение для ежедневного учёта личных расходов: быстрая запись траты,
сводка за месяц, разбивка по категориям и история с фильтрами. Стек — **Next.js
(App Router, TypeScript)**, **PostgreSQL**, **Prisma ORM** и **Docker Compose**.

Дополнительно реализован импорт электронных чеков из **Gmail по IMAP**: письма
ОФД разбираются в расход, магазин и товарные позиции, а нераспознанные чеки
попадают в отдельный блок для ручной проверки и привязки.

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
| `IMAP_HOST` | IMAP-сервер Gmail | `imap.gmail.com` |
| `IMAP_PORT` | IMAP-порт | `993` |
| `IMAP_USER` | Адрес Gmail | — |
| `IMAP_PASS` | Google App Password | — |
| `IMAP_MAILBOX` | Ящик или точный путь ярлыка Gmail | `INBOX` |
| `RECEIPT_SENDERS` | Разрешённые отправители ОФД через запятую | `ofdreceipt@beeline.ru,echeck@1-ofd.ru,noreply@ofd.ru` |
| `RECEIPT_SYNC_SINCE` | Дата начала учёта; более ранние письма/покупки игнорируются | `2026-12-01` |
| `CRON_SECRET` | Bearer-секрет для `POST /api/receipts/sync` | — |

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
| `npm test` | Запускает тесты парсеров чеков |
| `npm run db:generate` | Генерирует Prisma Client |
| `npm run db:migrate` | Создаёт и применяет миграцию в dev-режиме |
| `npm run db:deploy` | Применяет существующие миграции |
| `npm run db:seed` | Добавляет базовые категории |
| `npm run db:studio` | Открывает Prisma Studio |

## Подключение Gmail

Gmail не принимает обычный пароль аккаунта для IMAP. Нужен **пароль приложения
Google**, а в аккаунте должна быть включена двухэтапная аутентификация.

1. Включите 2-Step Verification в
   [настройках безопасности Google-аккаунта](https://myaccount.google.com/security).
2. Откройте [App Passwords](https://myaccount.google.com/apppasswords), создайте
   пароль для приложения (например, «Finance receipts») и скопируйте 16 символов.
3. В Gmail откройте **Settings → Forwarding and POP/IMAP → Enable IMAP**.
4. Заполните `.env`:

```dotenv
IMAP_HOST=imap.gmail.com
IMAP_PORT=993
IMAP_USER=you@gmail.com
IMAP_PASS=xxxx xxxx xxxx xxxx
IMAP_MAILBOX=INBOX
RECEIPT_SENDERS=ofdreceipt@beeline.ru,echeck@1-ofd.ru,noreply@ofd.ru
RECEIPT_SYNC_SINCE=2026-12-01
CRON_SECRET=длинная-случайная-строка
```

Если App Password скопирован с пробелами, удалите их. Для отдельного ярлыка
Gmail укажите его точный путь в `IMAP_MAILBOX` (например,
`Finance/Receipts`); для всего ящика используйте `INBOX`. Секрет для cron можно
сгенерировать командой `openssl rand -hex 32`.

После изменения `.env` перезапустите приложение (`npm run dev` или
`docker compose up -d --force-recreate app`).

### Как работает импорт

- Поиск идёт только по разрешённым `RECEIPT_SENDERS` и только с
  `RECEIPT_SYNC_SINCE` (по умолчанию **1 декабря 2026**). Более ранняя дата
  игнорируется даже при ручном изменении переменной.
- Письма читаются в read-only режиме: приложение не помечает их прочитанными и
  не удаляет.
- Специализированный парсер `ofdreceipt@beeline.ru` извлекает магазин,
  дату/время, товарные позиции, итог и `ФН / ФД / ФПД`. При успехе создаются
  `Expense`, `Receipt` и `ReceiptItem` в одной транзакции. Пятёрочка
  автоматически попадает в категорию «Продукты», остальные магазины — по
  простым правилам или в «Разное».
- Письма других ОФД сохраняются со статусом `PENDING` для ручной проверки.
  Ошибка разбора шаблона Билайн даёт `FAILED`.
- Дубликаты отсекаются по `externalMessageId` (Message-ID письма) и по
  уникальной тройке `ФН + ФД + ФПД`. Повторная синхронизация безопасна.
- За один запуск обрабатываются все найденные письма с даты начала учёта;
  повторный запуск пропускает уже импортированные.

Синхронизация запускается кнопкой **«Синхронизировать чеки из почты»** на
главной странице. Кнопка вызывает server action, поэтому `CRON_SECRET` не
передаётся в браузер.

Для внешнего cron используйте защищённый API:

```bash
curl -X POST http://localhost:3000/api/receipts/sync \
  -H "Authorization: Bearer $CRON_SECRET"
```

Пример ответа:

```json
{
  "data": {
    "imported": 2,
    "skipped": 5,
    "failed": 0,
    "pending": 1,
    "found": 8,
    "durationMs": 1830
  }
}
```

Без корректного заголовка API вернёт `401`; если `CRON_SECRET` не задан — `503`.

### Ручной разбор чеков

В блоке **«Проблемные чеки»** отображаются `PENDING` и `FAILED` записи. Можно
открыть чек, посмотреть исходный текст, распознанные позиции и фискальные
признаки, а затем привязать его к существующему расходу. После привязки чек
получает статус `PARSED` и исчезает из проблемного списка.

## API

Все суммы в API — **целые числа в копейках** (`12550` = `125,50 ₽`).
Даты — ISO 8601 с таймзоной (`2026-12-03T15:30:00.000Z`).

### Расходы

| Метод | Путь | Описание |
| --- | --- | --- |
| `GET` | `/api/expenses` | Список расходов |
| `POST` | `/api/expenses` | Создать расход |
| `GET` | `/api/expenses/:id` | Получить расход и полные позиции связанного чека |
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

### Чеки из почты

| Метод | Путь | Описание |
| --- | --- | --- |
| `POST` | `/api/receipts/sync` | Запустить IMAP-синхронизацию; требует `Authorization: Bearer <CRON_SECRET>` |
| `GET` | `/api/receipts` | Проблемные чеки (`PENDING` / `FAILED`) |
| `GET` | `/api/receipts/:id` | Полный чек: исходный текст, позиции, ФН/ФД/ФПД |
| `PATCH` | `/api/receipts/:id` | Привязать чек к расходу: `{ "expenseId": "<id>" }` |

`GET /api/expenses/:id` теперь возвращает не только расход, но и последний
связанный чек с полным списком `ReceiptItem`; в списке расходов есть краткая
информация о чеке и количество позиций.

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
- **Receipt** — `id`, `expenseId?`, `externalMessageId?` (`@unique`), `senderEmail?`,
  `subject?`, `receivedAt?`, `rawText?`, `imageUrl?`,
  `status: PENDING | PARSED | FAILED`, `fn?`, `fd?`, `fpd?`, `parsedAt?`,
  `parseError?`, `createdAt`.
- **ReceiptItem** — `id`, `receiptId`, `name`, `quantity` (Decimal),
  `price` (Int, копейки), `total` (Int, копейки), `position` (порядок строки).

Для чеков действует уникальный индекс по `[fn, fd, fpd]`: PostgreSQL допускает
несколько строк с `NULL`, поэтому ограничение применяется только к полностью
заполненной фискальной тройке. `externalMessageId` также уникален.

Связи и индексы:

```text
Category 1 ── * Expense 1 ── * Receipt 1 ── * ReceiptItem
```

`Receipt.expenseId` необязателен: чек можно загрузить и распознать до создания
расхода, а затем привязать к готовой записи. Удаление расхода не удаляет чек
(`SetNull`), а возвращает его в список проблемных со статусом `PENDING`, чтобы
позиции можно было привязать к другому расходу. Удаление чека каскадно удаляет
его позиции. Индексы по `spentAt`, `categoryId + spentAt`, `expenseId`, `status`,
`receivedAt` и `receiptId` подготовлены под историю и обработку чеков.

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
  schema.prisma            схема БД, чеки и фискальные уникальные индексы
  migrations/              SQL-миграции
  seed.ts                  базовые категории
src/
  app/
    page.tsx               серверная главная страница
    actions/receipts.ts    server action синхронизации для UI
    api/
      expenses/            CRUD расходов и детали чека
      receipts/            проблемные чеки и ручная привязка
      receipts/sync/       защищённая IMAP-синхронизация для cron
  components/              UI: форма, сводка, фильтры, чеки, модальные окна
  lib/
    receipts/
      config.ts            IMAP-конфигурация и дата начала учёта
      parser.ts            парсер Билайн ОФД + fallback
      ingest.ts            идемпотентное создание Expense/Receipt/ReceiptItem
      sync.ts              IMAP-поиск, mailparser и оркестрация
    validations/           схемы Zod
    services/              доступ к данным, агрегация, чтение чеков
    filters.ts             разрешение периода и фильтров
    dates.ts / format.ts   часовой пояс и форматирование
    api/                   обработка HTTP-ошибок
    prisma.ts              singleton Prisma Client
  types/                   DTO для UI
tests/
  receipts.test.ts         тесты парсеров на HTML/текстовых образцах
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
- IMAP-синхронизация не связана с UI напрямую: server action и защищённый API
  используют один и тот же сервис, поэтому импорт можно запускать вручную и по
  cron.
- Парсеры не ходят в БД — их можно тестировать на сохранённых HTML/текстовых
  образцах. Слой `ingest.ts` отвечает за дедупликацию и транзакцию.

## Ограничения и развитие

- Сейчас автоматический разбор реализован для шаблона Билайн ОФД
  (`ofdreceipt@beeline.ru`). Другие ОФД сохраняются как `PENDING` и требуют
  ручной проверки; для них можно добавить собственные парсеры в
  `src/lib/receipts/parser.ts`.
- Импортируются только письма и покупки начиная с 1 декабря 2026.
- Нет OCR изображений и LLM-разбора: используются только HTML/текстовые части
  письма. Поле `Receipt.imageUrl` оставлено для следующей итерации.
- Приложение не содержит аутентификации и рассчитано на личное локальное
  использование. Не публикуйте его в интернет без защиты; API синхронизации
  дополнительно защищён `CRON_SECRET`.
