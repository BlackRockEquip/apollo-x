cd "C:\Projects\Apollo X Working"
git add -A
@'
Dropdowns: open in front of everything and are easier to read

The Machine make dropdown (and the other search lists: Customer, Supplier, Apply job kit, link a PEX job) opened behind the frame of the card around it. Every search list is now drawn above the page at its own input box, opening upward when there is no room below. Their text is larger (14px, secondary text 12.5px). The machine / component boxes no longer sit in a layout container that trapped what opened from them.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UwKrkxX8njJN9P2UvfUiGX
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
