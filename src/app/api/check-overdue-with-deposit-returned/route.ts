import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isLeaseActiveOn } from "@/lib/rent-reminders";

// Read-only diagnostic, not a fixup — for "old tenants with terminated
// leases and a returned deposit still showing up as unpaid/overdue rent".
// For every lease whose SecurityDeposit already has a dateReturned (the
// clearest signal a tenancy is actually over), lists any RentPayment on
// that lease that's still unpaid, plus the lease's own startDate/endDate/
// periodic — the combination that explains whether the charge is a real
// unpaid balance from before move-out, or a phantom one the app kept
// generating because the lease was never marked ended/periodic=false in
// time. Same pattern as the other one-time /api/* routes: protected by
// normal login, just visit this URL while signed in. Safe to run
// repeatedly — it only reads.
export async function GET() {
  try {
    const deposits = await prisma.securityDeposit.findMany({
      where: { dateReturned: { not: null } },
      include: {
        lease: {
          include: {
            unit: { include: { projectEntity: true } },
            tenants: { include: { tenant: true } },
            rentPayments: { where: { paidDate: null }, orderBy: { period: "asc" } },
          },
        },
      },
    });

    const now = new Date();
    const rows = deposits
      .filter((d) => d.lease.rentPayments.length > 0)
      .map((d) => ({
        project: d.lease.unit.projectEntity.internalName,
        unit: d.lease.unit.unitNumber,
        tenants: d.lease.tenants.map((t) => t.tenant.name).join(", ") || null,
        leaseId: d.leaseId,
        leaseStartDate: d.lease.startDate.toISOString().slice(0, 10),
        leaseEndDate: d.lease.endDate?.toISOString().slice(0, 10) ?? null,
        leasePeriodic: d.lease.periodic,
        // Still "active" by the app's own definition right now? If true
        // despite the deposit being back, the lease record itself was
        // never updated to reflect the move-out (end date not set, or
        // periodic left on) — that's what's generating new charges.
        stillConsideredActiveNow: isLeaseActiveOn(d.lease, now),
        depositReturnedDate: d.dateReturned?.toISOString().slice(0, 10),
        unpaidCharges: d.lease.rentPayments.map((p) => ({
          period: p.period.toISOString().slice(0, 7),
          amountDue: p.amountDue.toString(),
          rentPaymentId: p.id,
        })),
      }));

    return NextResponse.json({
      ok: true,
      depositsReturnedChecked: deposits.length,
      leasesWithUnpaidChargesDespiteReturnedDeposit: rows.length,
      rows,
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}
