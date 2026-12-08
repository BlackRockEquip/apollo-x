cd "C:\Projects\Apollo X Working"
npx prisma generate
npx prisma migrate deploy
git add -A
@'
Multi job: each job has its own quote, sales order, invoice, payment, PO and transport

Each inside job (BRE1178-1, -2 ...) can now carry its own Commercial & logistics values. A job with nothing of its own follows the job's value (job 1's) and shows it in grey; typing gives that job its own, clearing goes back to following. Job 1 still edits the job's values directly, so clearing job 2 no longer removes job 1's. The facts strip follows the open job. New nullable JobItem columns (migration 20261208090000_job_item_commercial); existing data is unchanged.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UwKrkxX8njJN9P2UvfUiGX
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
