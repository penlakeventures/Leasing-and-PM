-- CreateTable
CREATE TABLE "waste_recycling_fees" (
    "id" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "month" TIMESTAMP(3) NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "waste_recycling_fees_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "waste_recycling_fees_month_idx" ON "waste_recycling_fees"("month");

-- CreateIndex
CREATE UNIQUE INDEX "waste_recycling_fees_unitId_month_key" ON "waste_recycling_fees"("unitId", "month");

-- AddForeignKey
ALTER TABLE "waste_recycling_fees" ADD CONSTRAINT "waste_recycling_fees_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
