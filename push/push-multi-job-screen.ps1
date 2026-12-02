cd "C:\Projects\Apollo X Working"
git add -A
@'
Multi-job screen: job list on the left, Edit job in a window, "mechanic" wording in Workshop

On a job with several jobs inside (for example BRE1243):
- The jobs are listed down the left (status, type, step progress, Overview, Add job, Print tags, Delivery note) and the selected job's summary bar, details and tabs fill the right. The list stays on screen while the right side scrolls.
- Edit job opens in a window, so the form no longer appears at the top of the page and you do not have to scroll up to use it. Esc or clicking outside closes it.
- Workshop says "mechanic" (Reassign mechanic, Save mechanics, Mechanics column, job card and list wording); Engineering keeps "machinist".

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UwKrkxX8njJN9P2UvfUiGX
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
