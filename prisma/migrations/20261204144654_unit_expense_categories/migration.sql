-- CreateTable
CREATE TABLE "unit_expenses" (
    "id" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "month" TIMESTAMP(3) NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "unit_expenses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "unit_expenses_month_idx" ON "unit_expenses"("month");

-- CreateIndex
CREATE UNIQUE INDEX "unit_expenses_unitId_month_category_key" ON "unit_expenses"("unitId", "month", "category");

-- AddForeignKey
ALTER TABLE "unit_expenses" ADD CONSTRAINT "unit_expenses_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
