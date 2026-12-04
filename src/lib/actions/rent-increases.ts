"use server";

import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOwnerAction } from "@/lib/require-owner";
import { withSaved } from "@/lib/saved-redirect";

// The "Rent increase history" report's one big form — every unit, every
// year currently in the visible window, keyed by name="rent-<unitId>-
// <year>". A blank or zero input clears any existing entry for that
// unit/year instead of storing a 0, so a year nobody's entered yet for a
// given unit doesn't accumulate as $0 (which would otherwise read as a
// real, reported 100% rent cut).
export async function upsertUnitAnnualRents(
  years: number[],
  redirectTo: string,
  formData: FormData,
) {
  await requireOwnerAction();

  const units = await prisma.unit.findMany({ select: { id: true } });

  await Promise.all(
    units.flatMap((u) =>
      years.map(async (year) => {
        const raw = formData.get(`rent-${u.id}-${year}`) as string | null;
        const amount = raw?.trim() ? Number(raw) : 0;
        if (amount > 0) {
          await prisma.unitAnnualRent.upsert({
            where: { unitId_year: { unitId: u.id, year } },
            create: { unitId: u.id, year, amount },
            update: { amount },
          });
        } else {
          await prisma.unitAnnualRent.deleteMany({ where: { unitId: u.id, year } });
        }
      }),
    ),
  );

  revalidatePath("/rent/increases");
  redirect(withSaved(redirectTo));
}
