"use server";

import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOwnerAction } from "@/lib/require-owner";
import { withSaved } from "@/lib/saved-redirect";

// Logs one new filter-replacement round in one submit — every unit
// checked on the form gets its own FilterReplacement row, dated and
// priced the same across the whole batch (the handyman does the
// portfolio in one visit, at one rate). Checking nothing is a no-op,
// not an error.
export async function logFilterReplacements(formData: FormData) {
  await requireOwnerAction();
  const dateRaw = formData.get("date") as string | null;
  const date = dateRaw ? new Date(dateRaw) : new Date();
  const amountRaw = formData.get("amount") as string | null;
  const amount = amountRaw?.trim() ? Number(amountRaw) : 50;
  const unitIds = formData.getAll("unitId") as string[];

  if (unitIds.length > 0) {
    await prisma.filterReplacement.createMany({
      data: unitIds.map((unitId) => ({ unitId, date, amount })),
    });
  }

  revalidatePath("/rent/filters");
  redirect(withSaved("/rent/filters"));
}

// Corrects a mis-logged round (wrong unit checked, duplicate submit) —
// removes just that one row, not the whole batch it was logged with.
export async function deleteFilterReplacement(id: string) {
  await requireOwnerAction();
  await prisma.filterReplacement.delete({ where: { id } });
  revalidatePath("/rent/filters");
  redirect("/rent/filters");
}
