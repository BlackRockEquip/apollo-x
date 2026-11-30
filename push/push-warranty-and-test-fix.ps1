cd "C:\Projects\Apollo X Working"
git add -A
@'
Warranty on PEX jobs, warranty job card fix, PEX return job carries the tick, test update

- The "Is warranty" tickbox is now offered on PEX supply and PEX return jobs (Outright sale still not).
- The printed Job Card and Job History follow the tickbox instead of the retired Warranty job type; a PEX job that is also warranty prints one "Warranty and PEX" block.
- A PEX return job created from a supply job copies the warranty tick and gets its own Pending claim record.
- testing-service test: a Testing Technician also holds TRAINING_VIEW (Tech Training gives it to every user type).

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UwKrkxX8njJN9P2UvfUiGX
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
