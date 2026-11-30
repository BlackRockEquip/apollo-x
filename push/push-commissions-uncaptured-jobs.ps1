cd "C:\Projects\Apollo X Working"
# Commissions: jobs not captured yet per rep. NEW MIGRATION (1 column + Internal Sales off) - run before/while deploying.
# Also deploys push-commissions-agreed-amount.ps1's migration if that was not pushed yet.
npx prisma migrate deploy
npx prisma generate
git add -A
@'
Commissions: list each rep's jobs that are not captured for commission yet

- Tracker: "Jobs not captured yet - <rep>" - every job in Jobs & WIP with that sales rep, received (or created) from 1 Feb 2026,
  any status, that has no commission line. Shows job (opens the job), date, customer, description, status and invoice.
  "Add to commission" opens the job dialog filled in from the job (linked job, rep, description, invoice no. and date); once
  saved it drops off the list. The rep buttons show "N jobs not captured".
- A job counts as captured when a commission line is linked to it or its job number appears in a line's job reference
  (e.g. "BRE743 / BRE744").
- Rep settings: new "Jobs not captured - List" tick per rep (CommissionRepSetting.listUncapturedJobs, default on). The
  migration switches it off for the "Internal Sales" rep (user request).
- Migration 20261130110000_commission_uncaptured_jobs.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01Uze9oXWX3xLwcuXjwaA43V
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
