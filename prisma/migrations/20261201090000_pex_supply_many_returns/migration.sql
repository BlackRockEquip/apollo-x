-- 2026-12-01: a PEX supply job can have more than one PEX return job. Each return job is its own PexRecord, so several records can
-- share one supplyJobId: the unique index becomes an ordinary one. No data changes.
DROP INDEX "PexRecord_supplyJobId_key";
CREATE INDEX "PexRecord_supplyJobId_idx" ON "PexRecord"("supplyJobId");
