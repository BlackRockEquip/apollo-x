cd "C:\Projects\Apollo X Working"
git add -A
@'
Multi job: machine details and the Edit window now keep what you type

On job 2 and later of a multi job, the Details tab machine boxes (make, model, serial, plant number, hours, component) edited the whole job instead of the open job, so changes did not stick. They now save to the open job when you leave the box. The Edit job window also saves your changes when closed with X, Esc or a click outside; Cancel still discards them.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UwKrkxX8njJN9P2UvfUiGX
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
