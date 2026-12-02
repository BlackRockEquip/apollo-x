cd "C:\Projects\Apollo X Working"
git add -A
@'
Job list layout: every tab stays beside the job list

On a job with several jobs, the Parts, Outwork, Testing, Failure reports, Photos & files, PEX and Activity tabs drew their content below the whole screen, running full width under the job list. They now sit in the same right-hand column as the Details tab, beside the job list.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UwKrkxX8njJN9P2UvfUiGX
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
