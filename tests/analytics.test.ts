import assert from "node:assert/strict";
import test from "node:test";

import {
  buildDailyFinanceSeries,
  buildMonthlyFinanceSeries,
  calculateAverageDaily,
  calculateMonthDelta,
} from "../src/lib/analytics/finance";
import { resolveExpenseFilter } from "../src/lib/filters";
import { buildExpenseWhere } from "../src/lib/services/expenses";

test("daily finance series groups income and expense by zoned day", () => {
  const points = buildDailyFinanceSeries(
    [
      { amount: 10000, type: "EXPENSE", spentAt: new Date("2026-12-02T10:00:00Z") },
      { amount: 50000, type: "INCOME", spentAt: new Date("2026-12-02T12:00:00Z") },
      { amount: 2500, type: "EXPENSE", spentAt: new Date("2026-12-03T09:00:00Z") },
    ],
    { year: 2026, month: 12, day: 2 },
    { year: 2026, month: 12, day: 3 },
    "Europe/Moscow",
  );

  assert.equal(points.length, 2);
  assert.equal(points[0].expense, 10000);
  assert.equal(points[0].income, 50000);
  assert.equal(points[1].expense, 2500);
});

test("monthly finance series keeps empty months and groups transactions", () => {
  const points = buildMonthlyFinanceSeries(
    [
      { amount: 10000, type: "EXPENSE", spentAt: new Date("2026-11-15T10:00:00Z") },
      { amount: 20000, type: "EXPENSE", spentAt: new Date("2026-12-02T10:00:00Z") },
    ],
    [
      { year: 2026, month: 10 },
      { year: 2026, month: 11 },
      { year: 2026, month: 12 },
    ],
    "Europe/Moscow",
  );

  assert.deepEqual(
    points.map((point) => point.expense),
    [0, 10000, 20000],
  );
});

test("average daily expense uses elapsed days for the current month", () => {
  const average = calculateAverageDaily(
    250000,
    { year: 2026, month: 12, day: 1 },
    { year: 2026, month: 12, day: 31 },
    { year: 2026, month: 12, day: 10 },
  );
  assert.equal(average, 25000);
});

test("month comparison calculates delta and percent safely", () => {
  assert.deepEqual(calculateMonthDelta(12000, 10000), { delta: 2000, percent: 20 });
  assert.deepEqual(calculateMonthDelta(5000, 0), { delta: 5000, percent: null });
  assert.deepEqual(calculateMonthDelta(0, 0), { delta: 0, percent: 0 });
});

test("finance query is always isolated from receipt-imported expenses", () => {
  const filter = resolveExpenseFilter(
    { q: "кофе" },
    "Europe/Moscow",
    new Date("2026-12-10T12:00:00Z"),
  );
  const where = buildExpenseWhere("owner-1", filter);

  assert.equal(where.ownerId, "owner-1");
  assert.equal(where.origin, "MANUAL");
  assert.ok(Array.isArray(where.OR));
  assert.equal(where.OR?.length, 2);
});
