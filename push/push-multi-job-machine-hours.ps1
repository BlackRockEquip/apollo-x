cd "C:\Projects\Apollo X Working"
git add -A
@'
Multi job: machine details save on every job, and send only what changed

Once a job has inside jobs the server ignores the job-level machine boxes (they mirror job 1), so the Details tab boxes now edit the open job's own record on every inside job, including job 1. Only the boxes that changed are sent, so typing Machine hours no longer re-sends the whole record.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UwKrkxX8njJN9P2UvfUiGX
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
