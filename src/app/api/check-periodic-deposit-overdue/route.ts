import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isDepositOverdue } from "@/lib/rules";

// Read-only diagnostic, not a fixup — for the fix in commit "Don't flag a
// periodic lease's deposit as return-overdue". Lists every currently-held
// deposit on a periodic lease that still carries a (now-ignored) old
// endDate, comparing the old overdue computation (raw endDate, the bug)
// against the fixed one (null for a periodic lease). Anything in this
// list with wasFlaggedBefore: true is a tenant who was shown as "10-day
// return deadline passed" before this fix, purely because of a stale
// endDate left on their lease — not a real deadline miss. Same pattern as
// the other one-time /api/* routes: protected by normal login, just visit
// this URL while signed in. Safe to run repeatedly — it only reads.
export async function GET() {
  try {
    const held = await prisma.securityDeposit.findMany({
      where: { dateReturned: null },
      include: {
        lease: {
          include: {
            unit: { include: { projectEntity: true } },
            tenants: { include: { tenant: true } },
          },
        },
      },
    });

    const affected = held
      .filter((d) => d.lease.periodic && d.lease.endDate)
      .map((d) => {
        const wasFlaggedBefore = isDepositOverdue({
          tenancyEndDate: d.lease.endDate,
          dateReturned: d.dateReturned,
        });
        const flaggedNow = isDepositOverdue({
          tenancyEndDate: null, // periodic lease — the fixed behavior
          dateReturned: d.dateReturned,
        });
        return {
          project: d.lease.unit.projectEntity.internalName,
          unit: d.lease.unit.unitNumber,
          tenants: d.lease.tenants.map((t) => t.tenant.name).join(", ") || null,
          leaseId: d.leaseId,
          leaseEndDateOnFile: d.lease.endDate?.toISOString().slice(0, 10) ?? null,
          wasFlaggedBefore,
          flaggedNow,
        };
      })
      .filter((row) => row.wasFlaggedBefore);

    return NextResponse.json({
      ok: true,
      heldDepositsChecked: held.length,
      periodicLeasesWithOldEndDate: held.filter((d) => d.lease.periodic && d.lease.endDate).length,
      wronglyFlaggedBeforeFix: affected.length,
      rows: affected,
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}
