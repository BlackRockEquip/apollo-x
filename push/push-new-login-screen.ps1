cd "C:\Projects\Apollo X Working"
git add -A
@'
New login screen

The left side of the login screen now shows what the system does: the job flow from received to delivered, jobs inside a job with their own steps and tabs, the modules, and the note that each company's data is kept separate. The sign-in card on the right is unchanged. The company logos strip stays removed.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UwKrkxX8njJN9P2UvfUiGX
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
