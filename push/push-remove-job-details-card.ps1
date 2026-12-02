cd "C:\Projects\Apollo X Working"
git add -A
@'
Job tabs: remove the Details table

On a job with several jobs, each job tab no longer shows the Details table (Customer PO, component, machine, Mechanic ETA and the Work requested / Condition on receipt boxes). The card is now just the job's title with Reassign mechanic, Edit job and Remove job; every field is still in the Edit job window.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UwKrkxX8njJN9P2UvfUiGX
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
