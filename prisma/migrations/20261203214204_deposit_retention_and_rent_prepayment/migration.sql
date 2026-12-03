-- CreateTable
CREATE TABLE "deposit_retentions" (
    "id" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "month" TIMESTAMP(3) NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "deposit_retentions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rent_prepayments" (
    "id" TEXT NOT NULL,
    "leaseId" TEXT NOT NULL,
    "sourceMonth" TIMESTAMP(3) NOT NULL,
    "targetPeriod" TIMESTAMP(3) NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rent_prepayments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "deposit_retentions_month_idx" ON "deposit_retentions"("month");

-- CreateIndex
CREATE UNIQUE INDEX "deposit_retentions_unitId_month_key" ON "deposit_retentions"("unitId", "month");

-- CreateIndex
CREATE INDEX "rent_prepayments_targetPeriod_idx" ON "rent_prepayments"("targetPeriod");

-- CreateIndex
CREATE UNIQUE INDEX "rent_prepayments_leaseId_sourceMonth_key" ON "rent_prepayments"("leaseId", "sourceMonth");

-- AddForeignKey
ALTER TABLE "deposit_retentions" ADD CONSTRAINT "deposit_retentions_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_prepayments" ADD CONSTRAINT "rent_prepayments_leaseId_fkey" FOREIGN KEY ("leaseId") REFERENCES "leases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
