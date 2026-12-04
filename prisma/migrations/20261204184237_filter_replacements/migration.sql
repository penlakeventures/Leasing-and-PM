-- CreateTable
CREATE TABLE "filter_replacements" (
    "id" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "filter_replacements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "filter_replacements_unitId_idx" ON "filter_replacements"("unitId");

-- AddForeignKey
ALTER TABLE "filter_replacements" ADD CONSTRAINT "filter_replacements_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
