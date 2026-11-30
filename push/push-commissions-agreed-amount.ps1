cd "C:\Projects\Apollo X Working"
# Commissions: agreed commission amount per job. NEW MIGRATION (1 column) - run before/while deploying.
npx prisma migrate deploy
npx prisma generate
git add -A
@'
Commissions: agreed commission amount on a job instead of a percentage

- Job dialog: "Commission on this job" - Rep's rate (default), Agreed amount (any rep), and for a rep with no target also A
  different rate / No commission. Agreed amount = a fixed rand value agreed for that job.
- Maths (calc.ts): an agreed-amount job is kept out of the target and the % altogether - its profit does not count towards the
  month's target or the % sum, and it always pays its agreed amount on top, so it is never paid twice (user decision). Months
  without agreed amounts work out exactly as before.
- Tracker month sum shows "% part + agreed = total"; the job row shows "Agreed amount - not in target"; the rep statement shows
  the same. CommissionLine.agreedCommission (migration 20261130100000_commission_agreed_amount).
- Tests for target and no-target reps.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01Uze9oXWX3xLwcuXjwaA43V
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
