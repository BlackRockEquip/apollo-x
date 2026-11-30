cd "C:\Projects\Apollo X Working"
git add -A
@'
Warranty: printed Job Card follows the tickbox, and the PEX return job carries the warranty tick

The printed Job Card and Job History looked for the retired Warranty job type, so a job with the "Is warranty" tickbox printed no warranty tag, block or "Cause of failure / findings" heading. They now follow the tickbox (still honouring the old type). A PEX job that is also warranty prints one block holding both the warranty and the PEX details; Job History lists them separately.

When a PEX supply job completes and the return job is created automatically, the return job now copies the warranty tick and gets its own Pending warranty claim record.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UwKrkxX8njJN9P2UvfUiGX
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
