cd "C:\Projects\Apollo X Working"
git add -A
@'
Job tabs: remove the job title / Change status strip

On a job with several jobs, the strip under the job's action bar (job number, name and a Change status box) is removed. The job list on the left, the steps at the top of the page and the action bar already say which job is open and let you move it.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UwKrkxX8njJN9P2UvfUiGX
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
