cd "C:\Projects\Apollo X Working"
git add -A
@'
New job: fields no longer stacked in a narrow column

On New Job the Machine / component and Job details cards each took a quarter of the form width and stacked their fields one per row, leaving a wide empty area beside them. Each card now spans the form column and lays its fields across it, about four to a row. Commercial & logistics and the Customer card are unchanged.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UwKrkxX8njJN9P2UvfUiGX
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
