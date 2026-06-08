/*
  Warnings:

  - Made the column `title` on table `bug_report` required. This step will fail if there are existing NULL values in that column.

*/
-- AlterTable
ALTER TABLE "bug_report" ALTER COLUMN "title" SET NOT NULL;
