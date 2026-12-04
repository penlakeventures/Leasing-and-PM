-- CreateTable
CREATE TABLE "project_variable_expenses" (
    "id" TEXT NOT NULL,
    "projectEntityId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "month" TIMESTAMP(3) NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "project_variable_expenses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "project_variable_expenses_month_idx" ON "project_variable_expenses"("month");

-- CreateIndex
CREATE UNIQUE INDEX "project_variable_expenses_projectEntityId_month_category_key" ON "project_variable_expenses"("projectEntityId", "month", "category");

-- AddForeignKey
ALTER TABLE "project_variable_expenses" ADD CONSTRAINT "project_variable_expenses_projectEntityId_fkey" FOREIGN KEY ("projectEntityId") REFERENCES "project_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
