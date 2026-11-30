cd "C:\Projects\Apollo X Working"
# Commissions: add a sales rep from the Commissions screen. No migration.
git add -A
@'
Commissions: add a sales rep from the Commissions screen

- "Add sales rep" on the Tracker (next to the rep buttons), on the Rep settings tab and in the no-reps message: name,
  commission rate % and monthly target in one dialog. No need to go to Settings > Users > User Setup.
- POST /api/v1/commissions/reps (COMMISSIONS_EDIT): adds to the company's Sales representative list (same list as User Setup
  and the job screen) and saves the rate/target. A name already on the list (any case) is reused and switched back on rather
  than duplicated; one that already has a commission rate is refused so its rate is never overwritten. Audited.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01Uze9oXWX3xLwcuXjwaA43V
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
