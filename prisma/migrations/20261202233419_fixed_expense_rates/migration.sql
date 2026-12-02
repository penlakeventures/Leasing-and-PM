-- CreateTable
CREATE TABLE "fixed_expense_rates" (
    "id" TEXT NOT NULL,
    "projectEntityId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fixed_expense_rates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "fixed_expense_rates_projectEntityId_category_idx" ON "fixed_expense_rates"("projectEntityId", "category");

-- CreateIndex
CREATE UNIQUE INDEX "fixed_expense_rates_projectEntityId_category_effectiveFrom_key" ON "fixed_expense_rates"("projectEntityId", "category", "effectiveFrom");

-- AddForeignKey
ALTER TABLE "fixed_expense_rates" ADD CONSTRAINT "fixed_expense_rates_projectEntityId_fkey" FOREIGN KEY ("projectEntityId") REFERENCES "project_entities"("id") ON DELETE CASCADE ON UPDATE CASCADE;
