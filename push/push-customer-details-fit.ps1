cd "C:\Projects\Apollo X Working"
git add -A
@'
Customer details card: fields fit inside the card

The Customer details fields used three fixed 180px columns, which ran past the edge of the card (Customer reference was cut off and the Customer box overlapped the Notes card). They now share the card's width, with the customer search and the site address / access notes on a full row.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UwKrkxX8njJN9P2UvfUiGX
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
