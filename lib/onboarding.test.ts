import { test } from "node:test";
import assert from "node:assert/strict";
import { onboardingSteps, progress, type OnboardingFacts } from "./onboarding.ts";

const empty: OnboardingFacts = {
  companyDetails: false, laborRates: 0, materials: 0, projects: 0, contracts: 0, foremen: 0, tickets: 0, signed: 0, submitted: 0,
  approved: 0, exported: 0, remindersOn: false, dailyReports: 0, budgets: 0, payApps: 0, lienWaivers: 0, marks: {},
};

test("a new company has nothing done and starts with company details", () => {
  const p = progress(onboardingSteps(empty));
  assert.equal(p.done, 0);
  assert.equal(p.total, 16);
  assert.equal(p.next?.key, "company");
});

test("steps tick from the data", () => {
  const steps = onboardingSteps({ ...empty, companyDetails: true, laborRates: 3, materials: 0, tickets: 1, marks: { pdf: "2026-11-30" } });
  const done = steps.filter((s) => s.done).map((s) => s.key);
  assert.deepEqual(done, ["company", "ticket", "pdf"]); // price book needs a material too
  assert.equal(progress(steps).next?.key, "pricebook");
});

test("everything done leaves no next step", () => {
  const all: OnboardingFacts = {
    companyDetails: true, laborRates: 1, materials: 1, projects: 1, contracts: 1, foremen: 1, tickets: 1, signed: 1, submitted: 1,
    approved: 1, exported: 1, remindersOn: true, dailyReports: 1, budgets: 1, payApps: 1, lienWaivers: 1, marks: { pdf: "x" },
  };
  const p = progress(onboardingSteps(all));
  assert.equal(p.done, 16);
  assert.equal(p.next, null);
  assert.equal(p.pct, 100);
});

test("step keys are unique", () => {
  const keys = onboardingSteps(empty).map((s) => s.key);
  assert.equal(new Set(keys).size, keys.length);
});
