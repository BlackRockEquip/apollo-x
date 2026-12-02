cd "C:\Projects\Apollo X Working"
git add -A
@'
Job details: change the open job's type from the Job type box

On a job with several jobs the Job type box in Job details is editable again and changes the type of the job that is open (job 2 of BRE1243 can be switched from Standard repair to Field service without opening Edit job). When the new type works through different steps, a confirmation warns that the job's status may go back to the first step of that type.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UwKrkxX8njJN9P2UvfUiGX
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
