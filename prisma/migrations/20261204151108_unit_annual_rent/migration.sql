-- CreateTable
CREATE TABLE "unit_annual_rents" (
    "id" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "unit_annual_rents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "unit_annual_rents_year_idx" ON "unit_annual_rents"("year");

-- CreateIndex
CREATE UNIQUE INDEX "unit_annual_rents_unitId_year_key" ON "unit_annual_rents"("unitId", "year");

-- AddForeignKey
ALTER TABLE "unit_annual_rents" ADD CONSTRAINT "unit_annual_rents_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
