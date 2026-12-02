cd "C:\Projects\Apollo X Working"
git add -A
@'
Job tabs: job action bar at the top

On a job with several jobs, the bar with the job's name and Reassign mechanic / Edit job / Remove job moves from the bottom of the Details tab to the top of the right side, above the summary bar. It is visible on every tab without scrolling.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UwKrkxX8njJN9P2UvfUiGX
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
