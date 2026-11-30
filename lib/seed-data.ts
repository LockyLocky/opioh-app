// Realistic sample data for a Reno electrical subcontractor. Used by the
// in-memory demo and by `npm run seed` to fill a real Supabase project.
// All names are made up.

import type { Company, Equipment, LaborRate, Material, Project, Status, TicketInput } from "./types.ts";

export type SeedTicket = TicketInput & {
  number: number;
  co_number: number | null;
  status: Status;
  created_by_name: string;
  gc_signer_name: string | null;
  signed_at: string | null;
  submitted_at: string | null;
  approved_at: string | null;
  billed_at: string | null;
  created_at: string;
};

export type SeedData = {
  company: Omit<Company, "id">;
  laborRates: Omit<LaborRate, "id">[];
  materials: Omit<Material, "id">[];
  equipment: Omit<Equipment, "id">[];
  projects: Omit<Project, "id">[];
  // project_id and labor_rate_id etc. hold indexes into the arrays above as strings, e.g. "p0", "l1"
  tickets: SeedTicket[];
};

export function buildSeedData(now = new Date()): SeedData {
  const day = 86_400_000;
  const ago = (d: number, hour = 15) => {
    const t = new Date(now.getTime() - d * day);
    t.setHours(hour, 0, 0, 0);
    return t.toISOString();
  };
  const date = (d: number) => ago(d).slice(0, 10);

  const laborRates: SeedData["laborRates"] = [
    { name: "Foreman", reg_rate: 128, ot_rate: 192, dt_rate: 256, cost_rate: 82, active: true },
    { name: "Journeyman Electrician", reg_rate: 115, ot_rate: 172.5, dt_rate: 230, cost_rate: 71, active: true },
    { name: "Apprentice", reg_rate: 78, ot_rate: 117, dt_rate: 156, cost_rate: 44, active: true },
    { name: "Low Voltage Technician", reg_rate: 98, ot_rate: 147, dt_rate: 196, cost_rate: 56, active: true },
  ];
  const materials: SeedData["materials"] = [
    { name: '3/4" EMT conduit', unit: "ft", unit_cost: 0.95, active: true },
    { name: '1" EMT conduit', unit: "ft", unit_cost: 1.65, active: true },
    { name: '3/4" EMT set-screw coupling', unit: "ea", unit_cost: 0.62, active: true },
    { name: "#12 THHN copper wire", unit: "ft", unit_cost: 0.28, active: true },
    { name: "#10 THHN copper wire", unit: "ft", unit_cost: 0.44, active: true },
    { name: "12/2 MC cable", unit: "ft", unit_cost: 1.1, active: true },
    { name: '4" square box with mud ring', unit: "ea", unit_cost: 5.4, active: true },
    { name: "20A duplex receptacle, commercial", unit: "ea", unit_cost: 4.25, active: true },
    { name: "20A single-pole breaker", unit: "ea", unit_cost: 14.5, active: true },
    { name: "2x4 LED troffer", unit: "ea", unit_cost: 96, active: true },
    { name: "Occupancy sensor, ceiling", unit: "ea", unit_cost: 58, active: true },
    { name: "1-5/8 strut channel, 10 ft", unit: "ea", unit_cost: 38, active: true },
    { name: "Fire caulk, 10 oz tube", unit: "ea", unit_cost: 17.75, active: true },
    { name: "Cat6 plenum cable", unit: "ft", unit_cost: 0.36, active: true },
  ];
  const equipment: SeedData["equipment"] = [
    { name: "19 ft scissor lift", unit: "day", rate: 185, active: true },
    { name: "45 ft boom lift", unit: "day", rate: 420, active: true },
    { name: "Service truck", unit: "hr", rate: 28, active: true },
    { name: "Core drill", unit: "day", rate: 95, active: true },
    { name: "Mini excavator", unit: "day", rate: 375, active: true },
  ];
  const projects: SeedData["projects"] = [
    { name: "Kestrel Medical Office, 3rd floor TI", number: "24-118", address: "1800 Kestrel Way, Reno, NV", gc_name: "Quarry Lane Builders", gc_contact_name: "Marcus Hale", gc_contact_email: "mhale@example.com", active: true },
    { name: "Larkspur Lofts, Phase 2", number: "24-131", address: "300 Larkspur Row, Reno, NV", gc_name: "Tallgrass & Finch Construction", gc_contact_name: "Priya Shah", gc_contact_email: "pshah@example.com", active: true },
    { name: "Bramblewood Logistics Center, Bldg C", number: "25-007", address: "75 Bramblewood Dr, Sparks, NV", gc_name: "Ninebark General Contractors", gc_contact_name: "Jim Okafor", gc_contact_email: "jokafor@example.com", active: true },
    // Out to bid: the proposal is still a draft.
    { name: "Tamarack Dental, new clinic", number: "25-019", address: "2240 Tamarack Bend, Reno, NV", gc_name: "Juniper Hollow Builders", gc_contact_name: "Elena Vasquez", gc_contact_email: "evasquez@example.com", active: true },
  ];

  const L = (i: number, workers: number, reg: number, ot = 0, dt = 0) => {
    const r = laborRates[i];
    return { labor_rate_id: `l${i}`, description: r.name, workers, reg_hours: reg, ot_hours: ot, dt_hours: dt, reg_rate: r.reg_rate, ot_rate: r.ot_rate, dt_rate: r.dt_rate };
  };
  const M = (i: number, quantity: number) => {
    const m = materials[i];
    return { material_id: `m${i}`, description: m.name, quantity, unit: m.unit, unit_cost: m.unit_cost };
  };
  const E = (i: number, quantity: number) => {
    const e = equipment[i];
    return { equipment_id: `e${i}`, description: e.name, quantity, unit: e.unit, rate: e.rate };
  };

  type T = Omit<SeedTicket, "work_date" | "number" | "co_number" | "signed_at" | "submitted_at" | "approved_at" | "billed_at" | "created_at" | "gc_signer_name"> & {
    daysAgo: number; // work date
    stageDays: number[]; // days ago each stage after draft was reached: [signed, submitted, approved, billed]
  };
  const raw: T[] = [
    { project_id: "p0", daysAgo: 52, stageDays: [52, 49, 38, 21], title: "Relocate 6 receptacles at nurse station", description: "Per owner walk-through, relocated six duplex receptacles from east wall to new casework layout. Pulled new #12 from existing j-boxes.", gc_reference: "RFI 041", labor: [L(1, 2, 8), L(2, 1, 8)], materials: [M(0, 60), M(3, 240), M(6, 6), M(7, 6)], equipment: [], status: "billed", created_by_name: "Luis Moreno" },
    { project_id: "p1", daysAgo: 45, stageDays: [45, 41, 30, 12], title: "Added lighting in trash enclosure", description: "GC directed four additional LED fixtures and an occupancy sensor in the new trash enclosure. Trenched not included.", gc_reference: "CCD 07", labor: [L(0, 1, 4), L(1, 2, 10)], materials: [M(9, 4), M(10, 1), M(1, 80), M(4, 320)], equipment: [E(0, 1)], status: "billed", created_by_name: "Dana Whitfield" },
    { project_id: "p2", daysAgo: 33, stageDays: [33, 30, 18], title: "Temporary power for added office trailer", description: "Ran temp feed to second GC office trailer added after mobilization. Includes 100A temp panel hookup.", gc_reference: "Directive 3", labor: [L(1, 2, 6), L(2, 2, 6)], materials: [M(4, 450), M(8, 4)], equipment: [E(2, 6), E(4, 1)], status: "approved", created_by_name: "Tom Reyes" },
    { project_id: "p0", daysAgo: 29, stageDays: [29, 27, 11], title: "Rework exam room 312 after wall shift", description: "Wall moved 18 in. after rough-in. Re-routed conduit, relocated 4 boxes and re-pulled circuits.", gc_reference: "ASI 12", labor: [L(1, 2, 9, 2), L(2, 1, 9)], materials: [M(0, 40), M(2, 12), M(3, 180), M(6, 4)], equipment: [], status: "approved", created_by_name: "Luis Moreno" },
    { project_id: "p1", daysAgo: 26, stageDays: [26, 24], title: "Fire caulk penetrations missed by others", description: "Firestopped 22 penetrations at level 3 corridor left open by other trades, at GC request.", gc_reference: "", labor: [L(2, 2, 7)], materials: [M(12, 14)], equipment: [E(0, 1)], status: "submitted", created_by_name: "Dana Whitfield" },
    { project_id: "p2", daysAgo: 23, stageDays: [23, 20], title: "Added dock door controls, doors 14-18", description: "Owner added five dock levelers. Ran power and controls to each door from panel LP-2.", gc_reference: "CO Request 9", labor: [L(0, 1, 10), L(1, 3, 10, 2)], materials: [M(1, 300), M(4, 1200), M(8, 5), M(11, 10)], equipment: [E(1, 2), E(2, 10)], status: "submitted", created_by_name: "Tom Reyes" },
    { project_id: "p0", daysAgo: 16, stageDays: [16, 13], title: "Data drops for added workstations", description: "Eight added workstations in billing office. Cat6 home runs to IDF 3B, terminated and tested.", gc_reference: "RFI 058", labor: [L(3, 2, 8)], materials: [M(13, 1400), M(6, 8)], equipment: [E(0, 1)], status: "submitted", created_by_name: "Luis Moreno" },
    { project_id: "p1", daysAgo: 9, stageDays: [9], title: "Saturday work: replace damaged feeder", description: "Feeder to unit 2B damaged by drywall contractor. Pulled new #10 and re-terminated on Saturday at GC request.", gc_reference: "Backcharge to drywall", labor: [L(0, 1, 0, 6), L(1, 2, 0, 6)], materials: [M(4, 380), M(0, 30)], equipment: [E(2, 4)], status: "signed", created_by_name: "Dana Whitfield" },
    { project_id: "p2", daysAgo: 6, stageDays: [6], title: "Core drill for added roof conduits", description: "Cored six 2 in. penetrations through slab for added rooftop unit feeders.", gc_reference: "", labor: [L(1, 2, 5)], materials: [M(12, 4)], equipment: [E(3, 1)], status: "signed", created_by_name: "Tom Reyes" },
    { project_id: "p0", daysAgo: 4, stageDays: [4], title: "Added circuits for break room appliances", description: "Two dedicated 20A circuits for added refrigerator and microwave.", gc_reference: "Owner request", labor: [L(1, 1, 6), L(2, 1, 6)], materials: [M(5, 140), M(8, 2), M(7, 2), { material_id: null, description: "Hospital-grade receptacle, special order", quantity: 2, unit: "ea", unit_cost: null }], equipment: [], status: "signed", created_by_name: "Luis Moreno" },
    { project_id: "p1", daysAgo: 1, stageDays: [], title: "Move panel LP-4 per revised layout", description: "Started relocating LP-4 nine feet north. Ticket in progress, GC to sign at end of day.", gc_reference: "ASI 19", labor: [L(0, 1, 8), L(1, 2, 8)], materials: [M(1, 40), M(11, 4)], equipment: [], status: "draft", created_by_name: "Dana Whitfield" },
  ];

  const signers = ["Marcus Hale", "Priya Shah", "Jim Okafor"];
  let co = 0;
  const tickets: SeedTicket[] = raw.map((t, i) => {
    const [s, sub, appr, bill] = t.stageDays;
    const hasCo = s !== undefined;
    return {
      project_id: t.project_id, work_date: date(t.daysAgo), title: t.title, description: t.description,
      gc_reference: t.gc_reference, labor: t.labor, materials: t.materials, equipment: t.equipment,
      status: t.status, created_by_name: t.created_by_name,
      number: 1001 + i,
      co_number: hasCo ? ++co : null,
      gc_signer_name: s !== undefined ? signers[Number(t.project_id.slice(1))] : null,
      created_at: ago(t.daysAgo, 8),
      signed_at: s !== undefined ? ago(s, 16) : null,
      submitted_at: sub !== undefined ? ago(sub, 10) : null,
      approved_at: appr !== undefined ? ago(appr, 11) : null,
      billed_at: bill !== undefined ? ago(bill, 9) : null,
    };
  });

  return {
    company: {
      name: "Copperhawk Electric",
      address: "410 Quillback Ct, Sparks, NV 89431",
      phone: "(775) 555-0142",
      license_no: "NV C-2 #0000000",
      labor_markup_pct: 15,
      material_markup_pct: 10,
      equipment_markup_pct: 10,
      material_tax_pct: 8.265,
      co_terms: "This change order covers only the work described above. Pricing is based on signed time and material tickets. Please sign and return to authorize billing.",
      reminders_enabled: true,
      reminder_first_days: 7,
      reminder_repeat_days: 7,
      reminder_max: 3,
      reminder_reply_to: "",
      acct_ar_account: "Accounts Receivable",
      acct_income_account: "Construction Income",
      acct_item_name: "Change Order",
      acct_terms_days: 30,
    },
    laborRates, materials, equipment, projects, tickets,
  };
}
