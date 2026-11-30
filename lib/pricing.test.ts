import { test } from "node:test";
import assert from "node:assert/strict";
import { applyPriceBook, priceTicket } from "./pricing.ts";

const markups = { labor_markup_pct: 15, material_markup_pct: 10, equipment_markup_pct: 10, material_tax_pct: 8.265 };

test("prices labor, materials, tax, equipment and markup", () => {
  const p = priceTicket(
    {
      labor: [
        { labor_rate_id: "a", description: "Journeyman", workers: 2, reg_hours: 8, ot_hours: 2, dt_hours: 0, reg_rate: 100, ot_rate: 150, dt_rate: 200 },
      ],
      materials: [{ material_id: null, description: "EMT 3/4", quantity: 100, unit: "ft", unit_cost: 1.5 }],
      equipment: [{ equipment_id: null, description: "Scissor lift", quantity: 1, unit: "day", rate: 250 }],
    },
    markups
  );
  assert.equal(p.labor, 2200); // 2 * (800 + 300)
  assert.equal(p.laborHours, 20);
  assert.equal(p.materials, 150);
  assert.equal(p.materialTax, 12.4); // 150 * 8.265% = 12.3975
  assert.equal(p.equipment, 250);
  assert.equal(p.laborMarkup, 330);
  assert.equal(p.materialMarkup, 16.24); // 162.4 * 10%
  assert.equal(p.equipmentMarkup, 25);
  assert.equal(p.subtotal, 2612.4);
  assert.equal(p.total, 2983.64);
  assert.equal(p.needsPricing, false);
});

test("flags lines with no price", () => {
  const p = priceTicket(
    { labor: [], materials: [{ material_id: null, description: "Special fitting", quantity: 2, unit: "ea", unit_cost: null }], equipment: [] },
    markups
  );
  assert.equal(p.needsPricing, true);
  assert.equal(p.total, 0);
});

test("foreman lines are priced from the price book, ignoring any prices sent", () => {
  const book = { labor: [{ id: "L1", reg_rate: 115, ot_rate: 172.5, dt_rate: 230 }], material: [{ id: "M1", unit_cost: 4.25 }], equipment: [{ id: "E1", rate: 85 }] };
  const input = {
    labor: [{ labor_rate_id: "L1", description: "Journeyman", workers: 2, reg_hours: 4, ot_hours: 0, dt_hours: 0, reg_rate: 1, ot_rate: 1, dt_rate: 1 }],
    materials: [
      { material_id: "M1", description: "Receptacle", quantity: 6, unit: "ea", unit_cost: 0.01 },
      { material_id: null, description: "Special fitting", quantity: 2, unit: "ea", unit_cost: 0.01 },
    ],
    equipment: [{ equipment_id: "E1", description: "Lift", quantity: 3, unit: "hr", rate: 0 }],
  };
  const out = applyPriceBook(input, book, null);
  assert.equal(out.labor[0].reg_rate, 115);
  assert.equal(out.materials[0].unit_cost, 4.25);
  assert.equal(out.materials[1].unit_cost, null); // typed in: office prices it
  assert.equal(out.equipment[0].rate, 85);
  assert.equal(priceTicket(out, { labor_markup_pct: 0, material_markup_pct: 0, equipment_markup_pct: 0, material_tax_pct: 0 }).needsPricing, true);
});

test("a foreman's edit keeps prices the office already filled in", () => {
  const book = { labor: [], material: [], equipment: [] };
  const existing = {
    labor: [], equipment: [],
    materials: [{ material_id: null, description: "Special fitting", quantity: 2, unit: "ea", unit_cost: 31.5 }],
  };
  const input = { labor: [], equipment: [], materials: [{ material_id: null, description: "special fitting ", quantity: 3, unit: "ea", unit_cost: null }] };
  assert.equal(applyPriceBook(input, book, existing).materials[0].unit_cost, 31.5);
  const other = { ...input, materials: [{ ...input.materials[0], description: "Other part" }] };
  assert.equal(applyPriceBook(other, book, existing).materials[0].unit_cost, null);
});
