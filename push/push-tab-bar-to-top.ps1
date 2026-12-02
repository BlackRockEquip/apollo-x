cd "C:\Projects\Apollo X Working"
git add -A
@'
Job tabs: tab bar at the top on every job

On a job with several jobs, the Details / Parts / Outwork / Testing / ... tab bar now sits straight under the summary bar for every job, including standard repairs such as BRE1243-2 where it was at the bottom of the page under the job cards. Customer details, Notes, Job details and Commercial & logistics move into the Details tab, as they already are for field service jobs.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UwKrkxX8njJN9P2UvfUiGX
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
