/*
  Warnings:

  - You are about to drop the column `trustAccountRef` on the `security_deposits` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "security_deposits" DROP COLUMN "trustAccountRef";
