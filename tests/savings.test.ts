import assert from "node:assert/strict";
import test from "node:test";

import { calculateSavingsForecast } from "../src/lib/services/savings";

test("savings forecast calculates monthly and annual estimates from basis points", () => {
  const forecast = calculateSavingsForecast(1_000_000, 850);
  assert.equal(forecast.annualIncome, 85_000);
  assert.equal(forecast.monthlyIncome, 7_083);
});

test("savings without a rate produce zero forecast", () => {
  assert.deepEqual(calculateSavingsForecast(500_000, null), {
    monthlyIncome: 0,
    annualIncome: 0,
  });
  assert.deepEqual(calculateSavingsForecast(500_000, 0), {
    monthlyIncome: 0,
    annualIncome: 0,
  });
});
