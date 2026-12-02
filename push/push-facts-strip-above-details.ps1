cd "C:\Projects\Apollo X Working"
git add -A
@'
Jobs with several jobs: summary bar above the Details card

On a job with more than one job inside it (for example BRE1243) the summary bar (Scheduled, Technician, Site, Machine, Total hours, Parts) sat below the selected job's Details card. It now sits between the job tabs and the Details card.

- JobItemsPanel takes an afterTabs slot drawn between the tabs and the Details card; JobWorkspace puts the facts strip there when the job tabs are on top.
- Other layouts are unchanged.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UwKrkxX8njJN9P2UvfUiGX
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
