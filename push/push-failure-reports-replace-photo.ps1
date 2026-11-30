cd "C:\Projects\Apollo X Working"
# Failure Reports: Replace image button on each photo; photo buttons in two columns. No migration.
git add -A
@'
Failure Reports: replace a photo in place; photo buttons in two columns

- User: "add a replace image button by each photo that allows user to replace the current photo in the position". New Replace
  button on every photo-page photo (and Replace image on the page 1 / page 2 slots): the new image takes the same place and keeps
  the description; old damage marks are cleared because they were drawn on the old photo.
- User: "make the buttons ... two columns". Column 1: up, down, mark damage. Column 2: P1, P2, delete. Replace spans both below.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01Uze9oWQMSgA2rwfJEsDMsg
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
