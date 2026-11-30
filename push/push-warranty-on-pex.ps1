cd "C:\Projects\Apollo X Working"
git add -A
@'
Warranty can be ticked on PEX supply and PEX return jobs

The "Is warranty" tickbox was only offered on Standard repair, Partial repair and Field service. PEX supply and PEX return jobs now allow it too (Outright sale still does not), so a warranty PEX job gets the Warranty tab and the warranty pill, and the server keeps the flag instead of switching it off. No database change.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UwKrkxX8njJN9P2UvfUiGX
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
