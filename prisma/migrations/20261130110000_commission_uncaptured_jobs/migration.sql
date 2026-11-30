-- Commissions: per rep, list their jobs that are not captured for commission yet (on by default).
ALTER TABLE "CommissionRepSetting" ADD COLUMN "listUncapturedJobs" BOOLEAN NOT NULL DEFAULT true;
-- User request 2026-11-30: leave the "Internal Sales" rep out of that list.
UPDATE "CommissionRepSetting" SET "listUncapturedJobs" = false
WHERE "salesRepresentativeId" IN (SELECT "id" FROM "SalesRepresentative" WHERE lower(trim("name")) = 'internal sales');
