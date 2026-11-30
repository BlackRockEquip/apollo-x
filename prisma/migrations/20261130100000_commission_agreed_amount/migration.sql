-- Commissions: an agreed commission amount on a job instead of a percentage (null = percentage, as before).
ALTER TABLE "CommissionLine" ADD COLUMN "agreedCommission" DECIMAL(14,2);
