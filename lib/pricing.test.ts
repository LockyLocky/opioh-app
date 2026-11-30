import { test } from "node:test";
import assert from "node:assert/strict";
import { priceTicket } from "./pricing.ts";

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
