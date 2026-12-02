cd "C:\Projects\Apollo X Working"
git add -A
@'
Job details: Job type shows the open job's type

On a job with several jobs (for example BRE1243), the Job type box in Job details showed the type of job 1 (Field service) even when job 2 (a standard repair) was open. It now shows the type of the job that is open. It stays read-only; each job's type is changed with Edit job.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UwKrkxX8njJN9P2UvfUiGX
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
