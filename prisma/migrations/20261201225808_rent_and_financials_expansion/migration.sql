-- AlterTable
ALTER TABLE "monthly_expenses" ADD COLUMN     "advertising" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "annualReturnsIncExpense" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "bankFees" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "cityFees" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "creditBackgroundChecks" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "federalTax" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "gst" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "provincialTax" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "reserveDepositToPM" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "taxAppealFees" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "rent_payments" ADD COLUMN     "amountPaid" DECIMAL(10,2);

-- CreateTable
CREATE TABLE "utility_contributions" (
    "id" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "month" TIMESTAMP(3) NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "utility_contributions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "utility_contributions_month_idx" ON "utility_contributions"("month");

-- CreateIndex
CREATE UNIQUE INDEX "utility_contributions_unitId_month_key" ON "utility_contributions"("unitId", "month");

-- AddForeignKey
ALTER TABLE "utility_contributions" ADD CONSTRAINT "utility_contributions_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
