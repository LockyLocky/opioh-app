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

// Prices a foreman's lines on the server. Foremen never see or send prices:
// a line picked from the price book gets today's price-book rate, a line that
// was already on the ticket keeps the price the office gave it, and anything
// else is left for the office to price.
export type PriceBook = {
  labor: { id: string; reg_rate: number; ot_rate: number; dt_rate: number }[];
  material: { id: string; unit_cost: number }[];
  equipment: { id: string; rate: number }[];
};
type Lines = { labor: LaborLine[]; materials: MaterialLine[]; equipment: EquipmentLine[] };

export function applyPriceBook<T extends Lines>(input: T, book: PriceBook, existing: Lines | null): T {
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const prior = <L extends { description: string }>(list: L[] | undefined, line: L, key: keyof L) =>
    list?.find((x) => x[key] === line[key] && same(x.description, line.description));
  return {
    ...input,
    labor: input.labor.map((l) => {
      const r = l.labor_rate_id ? book.labor.find((x) => x.id === l.labor_rate_id) : undefined;
      const p = r ?? prior(existing?.labor, l, "labor_rate_id");
      return { ...l, reg_rate: p?.reg_rate ?? 0, ot_rate: p?.ot_rate ?? 0, dt_rate: p?.dt_rate ?? 0 };
    }),
    materials: input.materials.map((m) => {
      const r = m.material_id ? book.material.find((x) => x.id === m.material_id) : undefined;
      return { ...m, unit_cost: r ? r.unit_cost : prior(existing?.materials, m, "material_id")?.unit_cost ?? null };
    }),
    equipment: input.equipment.map((e) => {
      const r = e.equipment_id ? book.equipment.find((x) => x.id === e.equipment_id) : undefined;
      return { ...e, rate: r ? r.rate : prior(existing?.equipment, e, "equipment_id")?.rate ?? null };
    }),
  };
}
