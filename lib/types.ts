import type { Access, Billing } from "./billing.ts";

// Shared shapes for the whole app. Money is stored in dollars with cents (numeric(12,2)).

export type Role = "owner" | "admin" | "foreman";

export const STATUSES = ["draft", "signed", "submitted", "approved", "billed"] as const;
export type Status = (typeof STATUSES)[number];

export type Company = {
  id: string;
  name: string;
  address: string;
  phone: string;
  license_no: string;
  labor_markup_pct: number;
  material_markup_pct: number;
  equipment_markup_pct: number;
  material_tax_pct: number;
  co_terms: string;
  // GC follow-up reminders
  reminders_enabled: boolean;
  reminder_first_days: number; // days after the change order is sent
  reminder_repeat_days: number; // days between follow-ups
  reminder_max: number; // stop after this many
  reminder_reply_to: string; // replies go here; blank = the owner's email
  // Accounting export
  acct_ar_account: string;
  acct_income_account: string;
  acct_item_name: string;
  acct_terms_days: number;
};

export type LaborRate = {
  id: string;
  name: string; // e.g. "Journeyman Electrician"
  reg_rate: number;
  ot_rate: number;
  dt_rate: number;
  cost_rate: number; // what an hour costs you (wages + burden), for job cost
  active: boolean;
};

export type Material = {
  id: string;
  name: string;
  unit: string; // ea, ft, box
  unit_cost: number;
  active: boolean;
};

export type Equipment = {
  id: string;
  name: string;
  unit: string; // hr, day
  rate: number;
  active: boolean;
};

export type CatalogKind = "labor" | "material" | "equipment";

export type Project = {
  id: string;
  name: string;
  number: string;
  address: string;
  gc_name: string;
  gc_contact_name: string;
  gc_contact_email: string;
  active: boolean;
};

export type LaborLine = {
  labor_rate_id: string | null;
  description: string; // classification, copied from the rate at entry
  workers: number;
  reg_hours: number;
  ot_hours: number;
  dt_hours: number;
  reg_rate: number;
  ot_rate: number;
  dt_rate: number;
};

export type MaterialLine = {
  material_id: string | null;
  description: string;
  quantity: number;
  unit: string;
  unit_cost: number | null; // null = foreman did not know it, office must price
};

export type EquipmentLine = {
  equipment_id: string | null;
  description: string;
  quantity: number;
  unit: string;
  rate: number | null;
};

export type Markups = {
  labor_markup_pct: number;
  material_markup_pct: number;
  equipment_markup_pct: number;
  material_tax_pct: number;
};

export type TicketInput = {
  project_id: string;
  work_date: string; // YYYY-MM-DD
  title: string;
  description: string;
  gc_reference: string; // the GC's RFI / CCD / directive number, if any
  labor: LaborLine[];
  materials: MaterialLine[];
  equipment: EquipmentLine[];
};

export type TicketSummary = {
  id: string;
  number: number;
  co_number: number | null;
  project_id: string;
  project_name: string;
  gc_name: string;
  work_date: string;
  title: string;
  status: Status;
  total: number;
  needs_pricing: boolean;
  created_at: string;
  signed_at: string | null;
  submitted_at: string | null;
  approved_at: string | null;
  billed_at: string | null;
  created_by_name: string;
  reminders_paused: boolean;
  exported_at: string | null; // sent to accounting
};

export type Photo = { id: string; url: string; caption: string };

export type Ticket = TicketSummary &
  TicketInput &
  Markups & {
    gc_signer_name: string | null;
    gc_signature: string | null; // PNG data URL
    photos: Photo[];
    project: Project;
  };

export type Member = { user_id: string; email: string; full_name: string; role: Role };

export type SessionInfo = {
  userId: string;
  email: string;
  fullName: string;
  role: Role;
  // The company on screen. While previewing, that's the sample company, not theirs.
  company: Company;
  access: Access;
  billing: Billing;
};

// One follow-up email to the GC about a change order waiting on approval.
export type ReminderLog = {
  id: string;
  ticket_id: string;
  sent_at: string;
  to_email: string;
  kind: "auto" | "manual";
  status: "sent" | "failed";
  detail: string;
};

// ---------- Daily reports ----------

export type DailyReport = {
  id: string;
  project_id: string;
  report_date: string; // YYYY-MM-DD
  weather: string;
  temp_high: number | null;
  temp_low: number | null;
  work_performed: string;
  delays: string;
  delay_hours: number;
  deliveries: string;
  visitors: string; // inspections, visitors, meetings
  safety: string;
  created_by_name: string;
  created_at: string;
};

export type CrewLine = {
  labor_rate_id: string | null;
  classification: string;
  workers: number;
  hours: number; // regular hours per worker
  ot_hours: number; // overtime hours per worker
  names: string;
};

export type DailyReportInput = Omit<DailyReport, "id" | "created_by_name" | "created_at"> & { crew: CrewLine[] };
