-- CreateTable
CREATE TABLE "filter_fees" (
    "id" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "month" TIMESTAMP(3) NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "filter_fees_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "filter_fees_month_idx" ON "filter_fees"("month");

-- CreateIndex
CREATE UNIQUE INDEX "filter_fees_unitId_month_key" ON "filter_fees"("unitId", "month");

-- AddForeignKey
ALTER TABLE "filter_fees" ADD CONSTRAINT "filter_fees_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
