cd "C:\Projects\Apollo X Working"
# Failure Reports: photo descriptions no longer cut off when printing. No migration.
git add -A
@'
Failure Reports: photo descriptions no longer cut off in the print preview

- User: "when typing in photo 2 description the text gets cut off when printing". Each preview line took the page's 16px default
  font as its minimum height, so lines were ~3px taller than planned and the last line was clipped. Lines now use their own size.
  Same fix clears the cover's company details line.
- Description boxes leave proper room for the DESCRIPTION heading; page 2 description may use up to half the space below the
  remark (photo shrinks) before the text gets smaller.
- Checked all boxes (cover, page 2, 1-4 photos per page, comments, notes) with short, multi-line and long text: none clipped.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01Uze9oWQMSgA2rwfJEsDMsg
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
