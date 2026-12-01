cd "C:\Projects\Apollo X Working"
git add -A
@'
PEX: link a return job that was already sent to PEX Inventory

A job sent straight to PEX Inventory has a standalone PEX record (no supply job). Typing its supply job's number in Previous job number, or using the supply job's Link button, did nothing because the job already counted as linked.

- Linking now adopts that standalone record: it keeps its status, return date and notes and gains the supply job.
- The supply job's own "Awaiting core" record is folded into it (its supply date and notes carry over), so the unit is no longer shown twice in PEX Tracking.
- A return job already chained to a supply job is still left alone.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UwKrkxX8njJN9P2UvfUiGX
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
