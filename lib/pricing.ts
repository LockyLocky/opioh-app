import type { EquipmentLine, LaborLine, Markups, MaterialLine } from "./types.ts";

// Turns a ticket's lines into a priced change order. Pure: same input, same output.

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function laborLineTotal(l: LaborLine): number {
  const w = l.workers || 0;
  return round2(w * ((l.reg_hours || 0) * (l.reg_rate || 0) + (l.ot_hours || 0) * (l.ot_rate || 0) + (l.dt_hours || 0) * (l.dt_rate || 0)));
}

export function laborLineHours(l: LaborLine): number {
  return (l.workers || 0) * ((l.reg_hours || 0) + (l.ot_hours || 0) + (l.dt_hours || 0));
}

export const materialLineTotal = (m: MaterialLine) => round2((m.quantity || 0) * (m.unit_cost ?? 0));
export const equipmentLineTotal = (e: EquipmentLine) => round2((e.quantity || 0) * (e.rate ?? 0));

export type PriceBreakdown = {
  labor: number;
  laborHours: number;
  laborMarkup: number;
  materials: number;
  materialTax: number;
  materialMarkup: number;
  equipment: number;
  equipmentMarkup: number;
  subtotal: number; // cost before markup (incl. tax)
  markup: number;
  total: number;
  needsPricing: boolean; // some line has no price yet
};

export function priceTicket(
  t: { labor: LaborLine[]; materials: MaterialLine[]; equipment: EquipmentLine[] },
  m: Markups
): PriceBreakdown {
  const labor = round2(t.labor.reduce((s, l) => s + laborLineTotal(l), 0));
  const laborHours = t.labor.reduce((s, l) => s + laborLineHours(l), 0);
  const materials = round2(t.materials.reduce((s, x) => s + materialLineTotal(x), 0));
  const equipment = round2(t.equipment.reduce((s, x) => s + equipmentLineTotal(x), 0));
  const materialTax = round2((materials * (m.material_tax_pct || 0)) / 100);
  const laborMarkup = round2((labor * (m.labor_markup_pct || 0)) / 100);
  const materialMarkup = round2(((materials + materialTax) * (m.material_markup_pct || 0)) / 100);
  const equipmentMarkup = round2((equipment * (m.equipment_markup_pct || 0)) / 100);
  const subtotal = round2(labor + materials + materialTax + equipment);
  const markup = round2(laborMarkup + materialMarkup + equipmentMarkup);
  const needsPricing =
    t.labor.some((l) => !(l.reg_rate > 0) && (l.reg_hours || 0) > 0) ||
    t.materials.some((x) => x.unit_cost === null || x.unit_cost === undefined) ||
    t.equipment.some((x) => x.rate === null || x.rate === undefined);
  return {
    labor, laborHours, laborMarkup, materials, materialTax, materialMarkup,
    equipment, equipmentMarkup, subtotal, markup, total: round2(subtotal + markup), needsPricing,
  };
}
