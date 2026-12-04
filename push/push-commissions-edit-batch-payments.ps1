cd "C:\Projects\Apollo X Working"
# Commissions: edit payments, pay several months in one go. No migration.
git add -A
@'
Commissions: edit recorded payments, pay outstanding commission in one go

- Payments recorded (Payouts tab): pencil on each payment opens "Edit payment" - change the amount, date paid, the month the
  payment is for (e.g. one booked to the wrong month) and the note. PUT /api/v1/commissions/payouts/[id], audited with before/after.
- "Pay outstanding" on the Payouts tab: every month (any year) with commission still owed, for all reps or one rep. Due /
  overdue / part-paid months start ticked, months still waiting on the client unticked; amount per month editable (defaults to
  what is owed); one date and note (defaults to "<this month> payout"); running total. Records one payment per month in one
  transaction. POST /api/v1/commissions/payouts/batch, audited as one batch.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01Uze9oXWX3xLwcuXjwaA43V
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
