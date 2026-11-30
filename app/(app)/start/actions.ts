"use server";

import { revalidatePath } from "next/cache";
import { getContext, isAdmin } from "@/lib/db";
import { markOnboarding } from "@/lib/billing-store";

// Hides the progress card on the board. The full list stays under More / Settings.
export async function dismissOnboarding() {
  const { session } = await getContext();
  if (!isAdmin(session) || session.access !== "full") return;
  await markOnboarding(session.billing.companyId, session.billing.onboarding, "dismissed");
  revalidatePath("/board");
  revalidatePath("/start");
}
