// Nevada's four statutory lien waiver and release forms, NRS 108.2457(5)(a)-(d).
// The wording below is the statute's, copied from the Nevada Legislature's
// NRS chapter 108 (leg.state.nv.us/NRS/NRS-108.html), checked November 2026.
// A waiver that isn't in one of these forms is unenforceable in Nevada, so
// don't edit the text. If the Legislature amends the section, update it here.

export const WAIVER_TYPES = ["conditional_progress", "unconditional_progress", "conditional_final", "unconditional_final"] as const;
export type WaiverType = (typeof WAIVER_TYPES)[number];

export type WaiverForm = {
  statute: string;
  title: [string, string];
  short: string;
  when: string; // plain-language: when to use it
  fields: ("payment_period" | "disputed_amount")[]; // extra fields beyond the five every form has
  body: string[];
  notice?: string; // must be printed at least as large as any other type on the page
  unconditional: boolean;
  final: boolean;
};

const CHECK_CONDITION = "Upon receipt by the undersigned of a check in the above-referenced Payment Amount payable to the undersigned, and when the check has been properly endorsed and has been paid by the bank on which it is drawn, this document becomes effective to release and the undersigned shall be deemed to waive any notice of lien, any private bond right, any claim for payment and any rights under any similar ordinance, rule or statute related to payment rights that the undersigned has on the above-described Property to the following extent:";

export const WAIVER_FORMS: Record<WaiverType, WaiverForm> = {
  conditional_progress: {
    statute: "NRS 108.2457(5)(a)",
    title: ["CONDITIONAL WAIVER AND RELEASE", "UPON PROGRESS PAYMENT"],
    short: "Conditional, progress",
    when: "You're asked for a waiver to get a progress payment and haven't been paid yet. Safe to send with a pay application.",
    fields: [],
    unconditional: false,
    final: false,
    body: [
      CHECK_CONDITION,
      "This release covers a progress payment for the work, materials or equipment furnished by the undersigned to the Property or to the Undersigned’s Customer which are the subject of the Invoice or Payment Application, but only to the extent of the Payment Amount or such portion of the Payment Amount as the undersigned is actually paid, and does not cover any retention withheld, any items, modifications or changes pending approval, disputed items and claims, or items furnished that are not paid. Before any recipient of this document relies on it, the recipient should verify evidence of payment to the undersigned. The undersigned warrants that he or she either has already paid or will use the money received from this progress payment promptly to pay in full all laborers, subcontractors, materialmen and suppliers for all work, materials or equipment that are the subject of this waiver and release.",
    ],
  },
  unconditional_progress: {
    statute: "NRS 108.2457(5)(b)",
    title: ["UNCONDITIONAL WAIVER AND RELEASE", "UPON PROGRESS PAYMENT"],
    short: "Unconditional, progress",
    when: "Only after a progress payment has actually been received and the check has cleared.",
    fields: [],
    unconditional: true,
    final: false,
    body: [
      "The undersigned has been paid and has received a progress payment in the above-referenced Payment Amount for all work, materials and equipment the undersigned furnished to the Customer for the above-described Property and does hereby waive and release any notice of lien, any private bond right, any claim for payment and any rights under any similar ordinance, rule or statute related to payment rights that the undersigned has on the above-described Property to the following extent:",
      "This release covers a progress payment for the work, materials and equipment furnished by the undersigned to the Property or to the Undersigned’s Customer which are the subject of the Invoice or Payment Application, but only to the extent of the Payment Amount or such portion of the Payment Amount as the undersigned is actually paid, and does not cover any retention withheld, any items, modifications or changes pending approval, disputed items and claims, or items furnished that are not paid. The undersigned warrants that he or she either has already paid or will use the money received from this progress payment promptly to pay in full all laborers, subcontractors, materialmen and suppliers for all work, materials or equipment that are the subject of this waiver and release.",
    ],
    notice: "Notice: This document waives rights unconditionally and states that you have been paid for giving up those rights. This document is enforceable against you if you sign it to the extent of the Payment Amount or the amount received. If you have not been paid, use a conditional release form.",
  },
  conditional_final: {
    statute: "NRS 108.2457(5)(c)",
    title: ["CONDITIONAL WAIVER AND RELEASE", "UPON FINAL PAYMENT"],
    short: "Conditional, final",
    when: "You're asked for a waiver to get the final payment (including retainage) and haven't been paid yet.",
    fields: ["payment_period", "disputed_amount"],
    unconditional: false,
    final: true,
    body: [
      CHECK_CONDITION,
      "This release covers the final payment to the undersigned for all work, materials or equipment furnished by the undersigned to the Property or to the Undersigned’s Customer and does not cover payment for Disputed Claims, if any. Before any recipient of this document relies on it, the recipient should verify evidence of payment to the undersigned. The undersigned warrants that he or she either has already paid or will use the money received from the final payment promptly to pay in full all laborers, subcontractors, materialmen and suppliers for all work, materials or equipment that are the subject of this waiver and release.",
    ],
  },
  unconditional_final: {
    statute: "NRS 108.2457(5)(d)",
    title: ["UNCONDITIONAL WAIVER AND RELEASE", "UPON FINAL PAYMENT"],
    short: "Unconditional, final",
    when: "Only after the final payment has actually been received and cleared. This gives up all remaining lien rights except listed disputed claims.",
    fields: ["disputed_amount"],
    unconditional: true,
    final: true,
    body: [
      "The undersigned has been paid in full for all work, materials and equipment furnished to the Customer for the above-described Property and does hereby waive and release any notice of lien, any private bond right, any claim for payment and any rights under any similar ordinance, rule or statute related to payment rights that the undersigned has on the above-described Property, except for the payment of Disputed Claims, if any, noted above. The undersigned warrants that he or she either has already paid or will use the money received from this final payment promptly to pay in full all laborers, subcontractors, materialmen and suppliers for all work, materials and equipment that are the subject of this waiver and release.",
    ],
    notice: "Notice: This document waives rights unconditionally and states that you have been paid for giving up those rights. This document is enforceable against you if you sign it, even if you have not been paid. If you have not been paid, use a conditional release form.",
  },
};

// NRS 108.2457(5)(e), shown in the app (it is not part of the forms).
export const BOUNCED_CHECK_RULE = "If the payment for a waiver is a check that doesn't clear, the waiver is void and your lien rights are unaffected (NRS 108.2457(5)(e)).";
