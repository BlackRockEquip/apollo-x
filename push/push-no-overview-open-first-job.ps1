cd "C:\Projects\Apollo X Working"
git add -A
@'
Job list: no Overview button, jobs open on the first job

On a job with several jobs the Overview button is removed from the job list. Opening the job now selects its first job (for example BRE1243-1) instead of the Overview, once per job so a later "All" choice in the Parts / Outwork filters is kept.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UwKrkxX8njJN9P2UvfUiGX
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
